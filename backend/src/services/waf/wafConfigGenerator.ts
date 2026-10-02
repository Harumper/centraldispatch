// SPDX-License-Identifier: AGPL-3.0-or-later
import Docker from 'dockerode';
import type { Prisma } from '@prisma/client';
type JsonValue = Prisma.JsonValue;
import fs from 'fs/promises';
import path from 'path';
import { CONFIG_BASE_PATH, HOST_CONFIG_PATH } from '../traefik/dockerClient.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

// WAF exclusion configs live on the SAME shared volume as dispatcher configs
// (traefik_instances), under a waf/ subdir. Two views of the same storage:
//   - in-container (where the API writes): CONFIG_BASE_PATH/waf/<container>/...
//   - host (what Docker binds into the WAF): HOST_CONFIG_PATH/waf/<container>/...
// The old /app/waf-configs path was NOT on any shared volume, so the bind source
// (resolved host-side by Docker) didn't exist → Docker mounted an empty dir over
// the CRS rules file → exclusions silently never reached ModSecurity. This mirrors
// the dispatcher mechanism (composeGenerator: HOST_CONFIG_PATH + containerName) —
// same single source of truth for the host path, no parallel translation.
const WAF_SUBDIR = 'waf';

/** In-container dir where the API writes a dispatcher's WAF configs (shared volume). */
export function wafConfigDir(containerName: string): string {
  return path.join(CONFIG_BASE_PATH, WAF_SUBDIR, containerName);
}

/** Host path of the exclusions file — the bind-mount SOURCE for the WAF container. */
export function wafExclusionsHostPath(containerName: string): string {
  return path.join(HOST_CONFIG_PATH, WAF_SUBDIR, containerName, 'exclusions.conf');
}

// Default WAF image
const WAF_IMAGE: string = process.env.WAF_IMAGE || 'registry.example.com/your-org/centraldispatch/waf:latest';

// A3/NONROOT: the WAF is the most attacker-adjacent container (it parses hostile
// HTTP by design), so it must be at least as confined as the Traefik dispatchers.
// The owasp/modsecurity-crs:nginx-alpine base already runs as the `nginx` user
// (uid/gid 101) and listens on a high port (8080, no privileged bind), so we can
// pin non-root, drop ALL capabilities with NO additions, and forbid privilege
// escalation. Verified: nginx starts, the OWASP CRS loads, and attacks are still
// blocked under this posture.
const WAF_RUN_UID = 101;
const WAF_RUN_GID = 101;

// Allowed request content-types (CRS rule 920420, tx.allowed_request_content_type).
// The CRS 4.x default omits text/plain, so socket.io long-polling
// (Content-Type: text/plain;charset=UTF-8) trips 920420 — a false positive.
// We WIDEN the CRS default (all its types) + text/plain; we never narrow it, and
// no rule is disabled.
// FORMAT (verified against rule 920420): it does
//   setvar:'tx.content_type=|%{tx.0}|'  ...  "!@within %{tx.allowed_request_content_type}"
// so each type MUST be pipe-wrapped ("|t1| |t2| … |tN|") — a bare "t1|t2" list makes
// @within miss and 920420 keeps firing. Override with WAF_ALLOWED_REQUEST_CONTENT_TYPE
// as a simple pipe/comma list; wrapping is applied here.
// TODO (enhancement): expose this per-dispatcher in the UI.
const DEFAULT_ALLOWED_CONTENT_TYPES: string[] = [
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'multipart/related',
  'text/xml',
  'application/xml',
  'application/soap+xml',
  'application/json',
  'application/cloudevents+json',
  'application/cloudevents-batch+json',
  'text/plain',
];
const allowedContentTypes: string[] = process.env.WAF_ALLOWED_REQUEST_CONTENT_TYPE
  ? process.env.WAF_ALLOWED_REQUEST_CONTENT_TYPE.split(/[|,]/).map(s => s.trim()).filter(Boolean)
  : DEFAULT_ALLOWED_CONTENT_TYPES;
const ALLOWED_REQUEST_CONTENT_TYPE: string = `|${allowedContentTypes.join('| |')}|`;

interface AnomalyThresholds {
  inbound: number;
  outbound: number;
}

interface WafExclusionItem {
  path: string;
  ruleIds: (string | number)[];
  description?: string;
  // Optional ModSecurity target (e.g. "ARGS:code"). Present → surgical exclusion
  // (ctl:ruleRemoveTargetById, rule kept for every other target). Absent → the
  // whole rule is removed on the path (ctl:ruleRemoveById), the Lot A behavior.
  target?: string;
}

export interface ExclusionPreset {
  id: string;
  name: string;
  description: string;
  exclusion: WafExclusionItem;
}

interface DispatcherLike {
  name: string;
  containerName: string;
  id: string;
  wafLevel: string;
  wafMode: string;
  wafPort?: number;
  wafExclusions?: WafExclusionItem[] | JsonValue;
}

/**
 * WAF Config Generator - Low-level config generation and container management
 *
 * Standalone functions for:
 * - Container naming
 * - ModSecurity configuration mapping
 * - Exclusions config file generation
 * - Docker container creation
 * - Exclusion presets
 */

/**
 * Generate container name from dispatcher
 */
export function getContainerName(dispatcher: DispatcherLike): string {
  return `waf-${dispatcher.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
}

/**
 * Convert WAF level to paranoia level
 */
export function getParanoiaLevel(wafLevel: string): number {
  const levels: Record<string, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, PARANOID: 4 };
  return levels[wafLevel] || 2;
}

/**
 * Convert WAF level to anomaly thresholds
 */
export function getAnomalyThresholds(wafLevel: string): AnomalyThresholds {
  const thresholds: Record<string, AnomalyThresholds> = {
    LOW: { inbound: 10, outbound: 8 },
    MEDIUM: { inbound: 5, outbound: 4 },
    HIGH: { inbound: 3, outbound: 2 },
    PARANOID: { inbound: 1, outbound: 1 }
  };
  return thresholds[wafLevel] || thresholds.MEDIUM;
}

/**
 * Convert WAF mode to ModSecurity rule engine setting
 */
export function getModSecRuleEngine(wafMode: string): string {
  return wafMode === 'BLOCK' ? 'On' : 'DetectionOnly';
}

// ---------------------------------------------------------------------------
// Last barrier against ModSecurity directive injection. The Zod schema
// (schemas/traefikEntryPoint.ts) is the first line of defense; exclusions stored
// before it existed, or reaching this code by any other path, are re-checked
// here. A value that could break out of the generated directive makes the whole
// generation FAIL (no config written) rather than produce an injectable file.
// ---------------------------------------------------------------------------
const MODSEC_PATH_RE = /^\/[A-Za-z0-9/_.~%-]*$/;
const MODSEC_RULE_ID_RE = /^\d{1,9}$/;
const MODSEC_TARGET_RE = /^[A-Z_]+(:[A-Za-z0-9_.-]+)?$/;

function assertModsecSafe(value: unknown, re: RegExp, field: string): string {
  const s = String(value);
  if (!re.test(s) || (field === 'path' && s.includes('..'))) {
    throw new Error(`[WafService] refusing to generate exclusions: ${field} "${s.slice(0, 40)}" could inject a ModSecurity directive`);
  }
  return s;
}

/** A `# comment` line can only be escaped by a line break: strip every control character. */
function safeComment(text: string | undefined, fallback: string): string {
  const cleaned = (text ?? '').replace(/\p{Cc}+/gu, ' ').trim().slice(0, 512);
  return cleaned || fallback;
}

/**
 * Generate exclusions config file for ModSecurity
 * This file is loaded BEFORE the CRS rules
 */
export async function generateExclusionsConfig(dispatcher: DispatcherLike): Promise<string> {
  const exclusions: WafExclusionItem[] = (dispatcher.wafExclusions as WafExclusionItem[]) || [];
  const configDir = wafConfigDir(dispatcher.containerName);
  const configPath = path.join(configDir, 'exclusions.conf');

  // Ensure config directory exists (on the shared volume — see wafConfigDir)
  await fs.mkdir(configDir, { recursive: true });

  // Generate ModSecurity exclusion rules
  const lines: string[] = [
    '# WAF Rule Exclusions - Auto-generated by Traefik Manager',
    `# Dispatcher: ${dispatcher.name}`,
    `# Generated: ${new Date().toISOString()}`,
    '',
    '# Placeholder rule to ensure valid config (required by ModSecurity)',
    'SecAction "id:999999,phase:1,pass,nolog"',
    '',
  ];

  // Monotonic id so the same ruleId can be excluded on several paths/targets
  // without colliding (1000000+ruleId collided when a rule appeared twice —
  // e.g. 942100 on ARGS:code AND ARGS:state — breaking config load).
  let exclusionId = 1000000;

  for (const exclusion of exclusions) {
    const { ruleIds, description } = exclusion;

    if (!exclusion.path || !ruleIds || ruleIds.length === 0) continue;

    // Every interpolated value is re-validated; see assertModsecSafe above.
    const urlPath = assertModsecSafe(exclusion.path, MODSEC_PATH_RE, 'path');
    const target = exclusion.target ? assertModsecSafe(exclusion.target, MODSEC_TARGET_RE, 'target') : undefined;
    const safeIds = ruleIds.map(id => assertModsecSafe(id, MODSEC_RULE_ID_RE, 'ruleId'));

    lines.push(`# ${safeComment(description, 'Custom exclusion')}${target ? ` (target ${target})` : ''}`);

    // One path-scoped SecRule per rule ID. With a target → ruleRemoveTargetById
    // (surgical: only that parameter), else ruleRemoveById (the whole rule).
    for (const ruleId of safeIds) {
      const ctl = target
        ? `ctl:ruleRemoveTargetById=${ruleId};${target}`
        : `ctl:ruleRemoveById=${ruleId}`;
      lines.push(
        `SecRule REQUEST_URI "@beginsWith ${urlPath}" "id:${exclusionId++},phase:1,pass,nolog,${ctl}"`
      );
    }
    lines.push('');
  }

  await fs.writeFile(configPath, lines.join('\n'));

  console.log(`[WafService] Generated exclusions config: ${configPath}`);
  return configPath;
}

/**
 * Create WAF container with environment configuration
 */
export async function createContainer(
  dispatcher: DispatcherLike,
  containerName: string,
  networkName: string,
  backendUrl: string,
  exclusionsPath: string
): Promise<Docker.Container> {
  const imageName = WAF_IMAGE;

  // WAF configuration
  const paranoia = getParanoiaLevel(dispatcher.wafLevel);
  const thresholds = getAnomalyThresholds(dispatcher.wafLevel);
  const ruleEngine = getModSecRuleEngine(dispatcher.wafMode);
  // The Master targets http://<waf>:<wafPort> (masterRoutingGenerator) — NGINX
  // must listen on the SAME port, so honor the DB field instead of hardcoding.
  const wafPort = dispatcher.wafPort || 8080;

  // Pull image if not present
  try {
    await docker.getImage(imageName).inspect();
    console.log(`[WafService] Image ${imageName} already exists`);
  } catch (err: unknown) {
    if ((err as { statusCode?: number }).statusCode === 404) {
      console.log(`[WafService] Pulling image ${imageName}...`);
      await new Promise<void>((resolve, reject) => {
        docker.pull(imageName, (pullErr: Error | null, stream: NodeJS.ReadableStream) => {
          if (pullErr) return reject(pullErr);
          docker.modem.followProgress(stream, (progressErr: Error | null, _output: { status?: string }[]) => {
            if (progressErr) return reject(progressErr);
            console.log(`[WafService] Image ${imageName} pulled successfully`);
            resolve();
          });
        });
      });
    } else {
      throw err;
    }
  }

  // Prepare volume binds for exclusions config. The bind SOURCE must be the HOST
  // path (Docker resolves it host-side), not the API-container path that
  // generateExclusionsConfig wrote to — the two are the same file on the shared
  // volume. `exclusionsPath` is only a truthiness guard that generation ran.
  const binds: string[] = [];
  if (exclusionsPath) {
    const hostExclusionsPath = wafExclusionsHostPath(dispatcher.containerName);
    binds.push(`${hostExclusionsPath}:/etc/modsecurity.d/owasp-crs/rules/REQUEST-900-EXCLUSION-RULES-BEFORE-CRS.conf:ro`);
  }

  const container = await docker.createContainer({
    Image: imageName,
    name: containerName,
    Hostname: containerName,
    // A3/NONROOT: run non-root (matches the image's own nginx user). Pinned
    // explicitly so a future image change can't silently drop back to root.
    User: `${WAF_RUN_UID}:${WAF_RUN_GID}`,
    Labels: {
      'traefik-manager': 'waf',
      'traefik-manager.type': 'nginx-modsecurity',
      'traefik-manager.dispatcher': dispatcher.name,
      'traefik-manager.dispatcher.id': dispatcher.id
    },
    Env: [
      `BACKEND=${backendUrl}`,
      `PORT=${wafPort}`,
      `MODSEC_RULE_ENGINE=${ruleEngine}`,
      // PARANOIA drives tx.blocking/detection_paranoia_level (proven: PARANOIA=3
      // → PL3 in the processed crs-setup.conf). BLOCKING_PARANOIA is redundant
      // but harmless; kept for explicitness. The wafLevel cursor is already live.
      `PARANOIA=${paranoia}`,
      `BLOCKING_PARANOIA=${paranoia}`,
      `ANOMALY_INBOUND=${thresholds.inbound}`,
      `ANOMALY_OUTBOUND=${thresholds.outbound}`,
      `ALLOWED_REQUEST_CONTENT_TYPE=${ALLOWED_REQUEST_CONTENT_TYPE}`,
      `MAX_FILE_SIZE=10485760`
    ],
    ExposedPorts: { [`${wafPort}/tcp`]: {} },
    // Overrides the image's HEALTHCHECK: probe 127.0.0.1 explicitly. `localhost`
    // resolves to [::1] in the image while nginx listens on IPv4 only → permanent
    // false "unhealthy". Set here so an already-pulled image is fixed at the next
    // redeploy without rebuilding it. Durations are nanoseconds (Docker API).
    Healthcheck: {
      Test: ['CMD-SHELL', `wget --no-verbose --tries=1 --spider http://127.0.0.1:${wafPort}/healthz || exit 1`],
      Interval: 30_000_000_000,
      Timeout: 10_000_000_000,
      StartPeriod: 10_000_000_000,
      Retries: 3
    },
    HostConfig: {
      NetworkMode: networkName,
      RestartPolicy: { Name: 'unless-stopped' },
      Binds: binds,
      // A3/NONROOT: drop every capability (nginx on 8080 as uid 101 needs none —
      // no privileged bind, no runtime setuid) and forbid privilege escalation.
      CapDrop: ['ALL'],
      SecurityOpt: ['no-new-privileges']
    }
  });

  await container.start();
  return container;
}

/**
 * Add common OAuth exclusion preset
 */
export function getOAuthExclusionPreset(): WafExclusionItem {
  return {
    path: '/oauth/',
    ruleIds: [
      930120,  // LFI - OS File Access
      931130,  // RFI - Off-Domain Reference
      942200,  // SQL Injection - comment obfuscation
      942340,  // SQL Injection - auth bypass
      942430,  // SQL Injection - special characters
    ],
    description: 'OAuth callbacks (Google, Facebook, etc.)'
  };
}

/**
 * Get common exclusion presets
 */
export function getExclusionPresets(): ExclusionPreset[] {
  return [
    {
      id: 'oauth',
      name: 'OAuth Callbacks',
      description: 'Excludes rules that commonly trigger on OAuth callback URLs',
      exclusion: getOAuthExclusionPreset()
    },
    {
      id: 'api-json',
      name: 'JSON API',
      description: 'Excludes rules that trigger on JSON payloads with special characters',
      exclusion: {
        path: '/api/',
        ruleIds: [942430, 942431, 942432],
        description: 'JSON API endpoints'
      }
    },
    {
      id: 'webhooks',
      name: 'Webhooks',
      description: 'Excludes rules for webhook endpoints that receive external data',
      exclusion: {
        path: '/webhook',
        ruleIds: [920420, 942100, 942200, 942430],
        description: 'Webhook endpoints'
      }
    }
  ];
}
