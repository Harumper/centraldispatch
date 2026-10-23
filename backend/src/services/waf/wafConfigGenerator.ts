// SPDX-License-Identifier: AGPL-3.0-or-later
import Docker from 'dockerode';
import type { Prisma } from '@prisma/client';
type JsonValue = Prisma.JsonValue;
import fs from 'fs/promises';
import path from 'path';
import { CONFIG_BASE_PATH, HOST_CONFIG_PATH } from '../traefik/dockerClient.js';
import { getAnomalyThresholds, getModSecRuleEngine } from './wafModsecParams.js';
import { ensureWafImage, wafImageTarget } from './wafImage.js';
import { wafHostRules, type WafDomainSettings } from './wafHostRules.js';

// Q1 extraction: same public surface as before, now served by the dedicated modules.
export { getParanoiaLevel, getAnomalyThresholds, getModSecRuleEngine } from './wafModsecParams.js';
export { getOAuthExclusionPreset, getExclusionPresets } from './wafExclusionPresets.js';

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

/**
 * Brique 4-ter — the rules live in a DIRECTORY bound on the CRS image's plugins hook (`plugins/*-before.conf`, loaded
 * after crs-setup and before the CRS rules: the rank of REQUEST-900). A directory, not a file bind: a file bind pins
 * the inode, so an atomic replace (temp + rename) would silently never reach the container. 'live' is served;
 * 'candidate' only feeds the pre-test (wafReload). `host` = the path Docker resolves for a bind source.
 */
export const WAF_RULES_MOUNT = '/opt/owasp-crs/plugins';
export const WAF_RULES_FILE = 'traefik-manager-before.conf';
export function wafRulesDir(containerName: string, which: 'live' | 'candidate' = 'live', host = false): string {
  return path.join(host ? HOST_CONFIG_PATH : CONFIG_BASE_PATH, WAF_SUBDIR, containerName, which === 'live' ? 'plugins' : 'candidate');
}

/** Write then rename in the same directory: a reader sees the old file or the new one, never a half-written one. */
export async function writeFileAtomic(dir: string, name: string, content: string): Promise<string> {
  await fs.mkdir(dir, { recursive: true });
  const target = path.join(dir, name);
  const tmp = path.join(dir, `.${name}.${process.pid}.tmp`); // never matches *-before.conf
  await fs.writeFile(tmp, content, { mode: 0o644 });
  await fs.rename(tmp, target);
  return target;
}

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


export interface WafExclusionItem {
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
 * The per-domain WAF rules for ModSecurity (brique 4: a block per domain, by Host), loaded BEFORE the CRS rules.
 * Throws (nothing produced) when a stored value could inject a directive (assertModsecSafe, in wafHostRules).
 */
export function renderRulesConfig(dispatcher: DispatcherLike & { domains?: WafDomainSettings[]; wafSuspended?: boolean | null }): string {
  const lines: string[] = [
    '# WAF Rule Exclusions - Auto-generated by Traefik Manager',
    `# Dispatcher: ${dispatcher.name}`,
    `# Generated: ${new Date().toISOString()}`,
    '',
    '# Placeholder rule to ensure valid config (required by ModSecurity)',
    'SecAction "id:999999,phase:1,pass,nolog"',
    '',
  ];

  // WAF lot A — suspended by an admin: said in the file, every domain DetectionOnly (container and routing unchanged).
  if (dispatcher.wafSuspended) lines.push('# SUSPENDED — every domain observes (DetectionOnly), whatever its own mode', '');
  // Brique 4: one block per WAF domain (engine, paranoia, thresholds, path-scoped exclusions), by Host — wafHostRules.
  lines.push(...wafHostRules(dispatcher.domains ?? [], { suspended: !!dispatcher.wafSuspended }));
  return lines.join('\n');
}

/** Write the served rules file (atomically, in the live rules directory — on the shared volume, see wafConfigDir). */
export async function generateExclusionsConfig(dispatcher: DispatcherLike & { domains?: WafDomainSettings[]; wafSuspended?: boolean | null }): Promise<string> {
  const configPath = await writeFileAtomic(wafRulesDir(dispatcher.containerName), WAF_RULES_FILE, renderRulesConfig(dispatcher));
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
  const imageName = wafImageTarget().ref;

  // Brique 4: the container-wide values only cover a Host no domain block matches (it should never reach the WAF —
  // only WAF domains are routed through it): blocking, PL1, the CRS default thresholds. Each domain sets its own.
  const paranoia = 1;
  const thresholds = getAnomalyThresholds('MEDIUM');
  const ruleEngine = getModSecRuleEngine('BLOCK');
  // The Master targets http://<waf>:<wafPort> (masterRoutingGenerator) — NGINX
  // must listen on the SAME port, so honor the DB field instead of hardcoding.
  const wafPort = dispatcher.wafPort || 8080;

  // Pinned by digest (wafImage.ts); the caller already ensured it is local, but a
  // direct call must not create on a missing image either — the pull is a no-op when present.
  await ensureWafImage(imageName);

  // Brique 4-ter: bind the rules DIRECTORY (host path — Docker resolves the bind source host-side) on the CRS
  // plugins hook, read-only. `exclusionsPath` is only a truthiness guard that generation ran.
  const binds: string[] = [];
  if (exclusionsPath) binds.push(`${wafRulesDir(dispatcher.containerName, 'live', true)}:${WAF_RULES_MOUNT}:ro`);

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
