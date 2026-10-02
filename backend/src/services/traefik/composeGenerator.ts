// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Compose Generator
 * Generates docker-compose.yml structures and creates Docker containers
 * for Traefik instances via Dockerode.
 */

import path from 'path';
import fs from 'fs/promises';
import Docker from 'dockerode';
import { docker, HOST_CONFIG_PATH, HOST_CERTS_PATH, connectContainerToNetwork, isExternal, controlNetworkName } from './dockerClient.js';
import { resolveTraefikImage } from '../appSettingsService.js';
import type { InstanceCertScope } from './acmeModes.js';
import { decrypt } from '../../utils/encryption.js';
import { emissionCredentials, providerOf, type DnsCredentialLike } from './emissionCredentials.js';
import { STATIC_HASH_LABEL, ENV_FINGERPRINT_LABEL, hashText, envFingerprint } from './staticDrift.js';

// A3/NONROOT: UID/GID non-root des instances Traefik générées. Valeurs arbitraires
// hors plage système ; l'image officielle traefik n'a pas d'utilisateur dédié.
export const TRAEFIK_RUN_UID = 2000;
export const TRAEFIK_RUN_GID = 2000;

/**
 * Ensure an image is present locally, pulling it if missing. Without this,
 * createContainer fails with "no such image" when the configured Traefik
 * image isn't cached — which can leave an instance down after a recreate.
 */
export async function ensureImagePulled(image: string): Promise<void> {
  try {
    await docker.getImage(image).inspect();
    return; // already present
  } catch {
    // not cached locally — pull below
  }
  await new Promise<void>((resolve, reject) => {
    docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) return reject(err);
      docker.modem.followProgress(stream, (e: Error | null) => (e ? reject(e) : resolve()));
    });
  });
}

/** Instance from Prisma with config and entryPoints relations (+ domains' certMode, A2) */
export interface InstanceForDeploy extends InstanceCertScope {
  id: string;
  name: string;
  role: string;
  parentId: string | null;
  containerName: string;
  httpPort: number;
  httpsPort: number;
  dashboardPort: number | null;
  metricsPort: number | null;
  dockerEnabled: boolean;
  dockerNetwork: string | null;
  config: {
    acmeEmail: string | null;
    acmeStorage: string | null;
  } | null;
  entryPoints: Array<{
    name: string;
    port: number;
    transport: string;
    routingMode: string;
    // EXP02-ACME: present in the Prisma rows (deployInstance includes entryPoints);
    // required by isAcmeEmitter so the same predicate can gate OVH_* injection.
    certResolver?: string | null;
  }>;
}

/** DNS credential row (any provider; secrets encrypted). Name kept for the existing call sites. */
export type OvhCredential = DnsCredentialLike;

/** Credential context for DNS challenge environment variables */
export interface CredentialContext {
  globalSettings?: {
    acmeChallengeType?: string;
    [key: string]: unknown;
  } | null;
  /** Hub credential (settings) — any provider since L2. */
  ovhCredential?: OvhCredential | null;
  /** Direct-emission credentials of domains in scope (L3). */
  extraCredentials?: OvhCredential[] | null;
}

/** Docker compose service configuration */
interface ComposeServiceConfig {
  image: string;
  container_name: string;
  restart: string;
  expose?: string[];
  ports?: string[];
  environment?: string[];
  volumes: string[];
  networks: string[];
  [key: string]: unknown;
}

/** Docker compose file structure */
export interface DockerComposeStructure {
  version: string;
  services: Record<string, ComposeServiceConfig>;
  networks: Record<string, { external: boolean }>;
}

/**
 * Build the DNS-01 environment of an ACME emitter: the lego variables of every emission
 * credential (hub, and domain-level ones in L3), dispatched on the credential's provider.
 * EXP02-ACME: single point of guard — emissionCredentials() applies the SAME predicate as the
 * certResolver gate (emitter + DNS challenge + a DNS_WILDCARD domain in scope), so an internal
 * dispatcher can never receive a decrypted credential.
 */
/**
 * lego env vars of one credential, decrypted here, at the single injection point:
 *  - OVH        → OVH_ENDPOINT / OVH_APPLICATION_KEY / OVH_APPLICATION_SECRET / OVH_CONSUMER_KEY (unchanged)
 *  - CLOUDFLARE → CF_DNS_API_TOKEN (+ CF_ZONE_API_TOKEN when a separate Zone:Read token is set)
 * lego reads both sets in the same process, so a Master can emit for several providers.
 */
export function envForCredential(cred: DnsCredentialLike): string[] {
  const p = providerOf(cred);
  if (p === 'OVH') {
    return [
      `OVH_ENDPOINT=${cred.endpoint || 'ovh-eu'}`,
      `OVH_APPLICATION_KEY=${decrypt(cred.appKey)}`,
      `OVH_APPLICATION_SECRET=${decrypt(cred.appSecret)}`,
      `OVH_CONSUMER_KEY=${decrypt(cred.consumerKey)}`,
    ];
  }
  if (p === 'CLOUDFLARE') {
    const env = [`CF_DNS_API_TOKEN=${decrypt(cred.apiToken)}`];
    const zone = decrypt(cred.zoneApiToken);
    if (zone) env.push(`CF_ZONE_API_TOKEN=${zone}`);
    return env;
  }
  return [];
}

function buildDnsEnvVars(credentialContext: CredentialContext, instance: InstanceForDeploy): string[] {
  return emissionCredentials(credentialContext, instance).flatMap(envForCredential);
}

/**
 * Generate a docker-compose.yml structure for a Traefik instance
 * @param instance - The instance with entryPoints, config, etc.
 * @param configPath - The config directory path inside this container
 * @param credentialContext - { globalSettings, ovhCredential } for DNS challenge env vars
 * @returns The docker-compose structure
 */
export async function generateDockerCompose(
  instance: InstanceForDeploy,
  configPath: string,
  credentialContext: CredentialContext = {},
  networks: string[] = []
): Promise<DockerComposeStructure> {
  const image: string = await resolveTraefikImage();
  const hostPath: string = path.join(HOST_CONFIG_PATH, instance.containerName);
  const isInternalOnly: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;
  // FEAT-CUSTOMCFG: the Master mounts the dynamic DIRECTORY (parent folder —
  // required for fsnotify watch on a Docker volume, holds generated.yml +
  // optional custom.yml); dispatchers keep mounting the single dynamic.yml file.
  const dynamicMount: string = instance.role === 'MASTER'
    ? `${hostPath}/dynamic:/etc/traefik/dynamic`
    : `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`;

  // Generate ports from entry points
  const ports: string[] = [];

  if (!isInternalOnly) {
    if (instance.entryPoints && instance.entryPoints.length > 0) {
      for (const ep of instance.entryPoints) {
        if (ep.transport === 'UDP') {
          ports.push(`${ep.port}:${ep.port}/udp`);
        } else {
          ports.push(`${ep.port}:${ep.port}`);
        }
      }
    } else {
      ports.push(`${instance.httpPort}:80`);
      ports.push(`${instance.httpsPort}:443`);
    }

    if (instance.dashboardPort) {
      // Dashboard/API (api.insecure) is bound to the host loopback only: reach it
      // through an SSH tunnel, never from the LAN/Internet (it has no auth).
      ports.push(`127.0.0.1:${instance.dashboardPort}:8080`);
    }
  }

  // Publish the Prometheus metrics port (internal :8082) — also for internal
  // dispatchers, so the monitoring host can scrape each instance.
  if (instance.metricsPort) {
    ports.push(`${instance.metricsPort}:8082`);
  }

  const environment: string[] = buildDnsEnvVars(credentialContext, instance);

  const serviceConfig: ComposeServiceConfig = {
    image,
    container_name: instance.containerName,
    // A3/NONROOT: run as non-root with only the capability needed to bind 80/443.
    user: `${TRAEFIK_RUN_UID}:${TRAEFIK_RUN_GID}`,
    cap_drop: ['ALL'],
    cap_add: ['NET_BIND_SERVICE'],
    restart: 'unless-stopped',
    expose: isInternalOnly ? ['80'] : undefined,
    ports: ports.length > 0 ? ports : undefined,
    environment: environment.length > 0 ? environment : undefined,
    // A1/EXP-01: the Docker socket is deliberately NOT mounted. It was dead
    // (0/12 instances use providers.docker — all providers.file), so removing it
    // breaks nothing. Docker discovery for the api stays via dockerproxy.
    volumes: [
      `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
      dynamicMount,
      `${hostPath}/letsencrypt:/letsencrypt`,
      `${HOST_CERTS_PATH}:/certs:ro`
    ],
    // A2-PREFLIGHT: documentary networks = the validated `applied` set passed by
    // deployInstance. This compose is preview-only (never `up`'d — see below), so
    // when called without a plan (preview route) we show the instance's likely
    // control network cd-ctrl-<slug>, not the removed flat traefik_network.
    networks: networks.length > 0 ? [...networks] : [controlNetworkName(instance.containerName)]
  };

  // Remove undefined keys
  Object.keys(serviceConfig).forEach((key: string) => {
    if (serviceConfig[key] === undefined) delete serviceConfig[key];
  });

  // All A2 networks (cd-ctrl-* created manually, cd-ext-* external) are declared
  // external here — the documentary compose is not used for `up`; Dockerode does
  // the real create/attach in createContainer.
  const networksConfig: Record<string, { external: boolean }> = {};
  for (const net of serviceConfig.networks) networksConfig[net] = { external: true };

  return {
    version: '3.8',
    services: {
      [instance.containerName]: serviceConfig
    },
    networks: networksConfig
  };
}

/**
 * Create a Docker container for a Traefik instance using Dockerode
 * @param instance - The instance with entryPoints, config, etc.
 * @param configPath - The config directory path
 * @param credentialContext - { globalSettings, ovhCredential } for DNS challenge env vars
 * @returns The created Docker container
 */
export async function createContainer(
  instance: InstanceForDeploy,
  configPath: string,
  credentialContext: CredentialContext = {},
  networks: string[] = []
): Promise<Docker.Container> {
  // A2: an instance MUST have at least one resolved network. deployInstance always
  // passes a non-empty plan.applied (DISPATCHER → [cd-ctrl-self]; MASTER → never
  // empty via the transition-safety unshift). An empty set here means that
  // invariant was broken upstream → fail loud (before any image pull / chown)
  // rather than silently landing on the removed flat traefik_network.
  if (networks.length === 0) {
    throw new Error(`[composeGenerator] no resolved network for ${instance.containerName} — aborting create`);
  }

  const image: string = await resolveTraefikImage();
  const hostPath: string = path.join(HOST_CONFIG_PATH, instance.containerName);
  const isInternalOnly: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;
  // FEAT-CUSTOMCFG: Master mounts the dynamic DIRECTORY; dispatchers the file.
  const dynamicMount: string = instance.role === 'MASTER'
    ? `${hostPath}/dynamic:/etc/traefik/dynamic`
    : `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`;

  // Build exposed ports and port bindings
  const ExposedPorts: Record<string, Record<string, never>> = {};
  const PortBindings: Record<string, Array<{ HostIp?: string; HostPort: string }>> = {};

  if (isInternalOnly) {
    ExposedPorts['80/tcp'] = {};
  } else if (instance.entryPoints && instance.entryPoints.length > 0) {
    for (const ep of instance.entryPoints) {
      const protocol: string = ep.transport === 'UDP' ? 'udp' : 'tcp';
      const portKey: string = `${ep.port}/${protocol}`;
      ExposedPorts[portKey] = {};
      PortBindings[portKey] = [{ HostPort: ep.port.toString() }];
    }
  } else {
    ExposedPorts['80/tcp'] = {};
    ExposedPorts['443/tcp'] = {};
    PortBindings['80/tcp'] = [{ HostPort: instance.httpPort.toString() }];
    PortBindings['443/tcp'] = [{ HostPort: instance.httpsPort.toString() }];
  }

  if (instance.dashboardPort && !isInternalOnly) {
    ExposedPorts['8080/tcp'] = {};
    // Loopback only (no auth on the dashboard) — SSH tunnel to reach it.
    PortBindings['8080/tcp'] = [{ HostIp: '127.0.0.1', HostPort: instance.dashboardPort.toString() }];
  }

  // Prometheus metrics port (also for internal dispatchers).
  if (instance.metricsPort) {
    ExposedPorts['8082/tcp'] = {};
    PortBindings['8082/tcp'] = [{ HostPort: instance.metricsPort.toString() }];
  }

  const Env: string[] = buildDnsEnvVars(credentialContext, instance);

  // B4: remember what this container starts with, so a later static change
  // (traefik.yml content, injected ACME credential) can be flagged "recreate required".
  const staticYml = await fs.readFile(path.join(configPath, 'traefik.yml'), 'utf-8').catch(() => '');
  const Labels: Record<string, string> = {
    'traefik-manager': 'instance',
    [STATIC_HASH_LABEL]: hashText(staticYml),
    [ENV_FINGERPRINT_LABEL]: envFingerprint(credentialContext, instance),
  };

  const containerConfig: Docker.ContainerCreateOptions = {
    Image: image,
    name: instance.containerName,
    Labels,
    // A3/NONROOT: run the instance as a non-root user.
    User: `${TRAEFIK_RUN_UID}:${TRAEFIK_RUN_GID}`,
    ExposedPorts,
    Env: Env.length > 0 ? Env : undefined,
    HostConfig: {
      // A1/EXP-01: Docker socket deliberately NOT bound (dead — all instances
      // use providers.file). Removing it breaks nothing; the api keeps dockerproxy.
      Binds: [
        `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
        dynamicMount,
        `${hostPath}/letsencrypt:/letsencrypt`,
        `${HOST_CERTS_PATH}:/certs:ro`
      ],
      // A3/NONROOT: drop every capability, keep only NET_BIND_SERVICE so the
      // non-root process can still bind privileged ports 80/443.
      CapDrop: ['ALL'],
      CapAdd: ['NET_BIND_SERVICE'],
      RestartPolicy: { Name: 'unless-stopped' },
      // A2-PREFLIGHT: primary network = first of the validated `applied` set
      // (computed by deployInstance via the preflight controller). Guaranteed
      // non-empty by the guard above — no flat-network fallback.
      NetworkMode: networks[0]
    }
  };

  if (Object.keys(PortBindings).length > 0) {
    containerConfig.HostConfig!.PortBindings = PortBindings;
  }

  // A3/NONROOT: make /letsencrypt owned by the runtime UID before start. For the
  // Master (the only instance carrying acme.json) this also enforces acme.json is
  // 600 + uid 2000, aborting otherwise to avoid Let's Encrypt re-issuance. For
  // dispatchers (empty /letsencrypt) it is a no-op on acme.json.
  await ensureLetsencryptOwnership(configPath, instance.role);

  // Pull the image first so creation never fails on a missing local image.
  await ensureImagePulled(image);

  const container: Docker.Container = await docker.createContainer(containerConfig);

  // A2: multi-homing. Docker accepts ONE network at create (NetworkMode); attach
  // the remaining validated networks BEFORE start so DNS-by-name is ready at boot.
  // Re-applied on every (re)create → persistent multi-homing, no manual connect.
  // External cd-ext-* use allowMissing so an absent external stack never aborts.
  for (const net of networks.slice(1)) {
    await connectContainerToNetwork(net, instance.containerName, { allowMissing: isExternal(net) });
  }

  await container.start();
  return container;
}

/**
 * A3/NONROOT — make <configPath>/letsencrypt usable by the non-root runtime UID,
 * WITHOUT ever re-issuing certificates. Two regimes by role:
 *
 *  - ALL roles: chown the dir (and any present entries) to the runtime UID/GID and
 *    chmod the DIRECTORY only to 700. `chown(2)` does NOT change st_mode, so an
 *    existing acme.json keeps its 600. All steps are best-effort and the entry
 *    loop is a no-op when /letsencrypt is empty (dispatchers) — it never touches
 *    a non-existent acme.json and never throws on an empty dir.
 *
 *  - MASTER only (the sole instance carrying acme.json): additionally re-affirm
 *    acme.json to 600 and VERIFY it is exactly 600 + owned by the runtime UID
 *    before start. If not, THROW — aborting the deploy rather than letting Traefik
 *    crash-loop or silently re-issue (Let's Encrypt rate-limit guard). A missing
 *    acme.json (first issuance) is allowed.
 *
 * Dispatchers get NO acme.json treatment — their /letsencrypt is empty by design.
 * The API must run as root for chown to take effect; otherwise the Master verify
 * step catches a still-root-owned acme.json and aborts cleanly.
 */
export async function ensureLetsencryptOwnership(configPath: string, role: string): Promise<void> {
  const leDir = path.join(configPath, 'letsencrypt');
  const acmeFile = path.join(leDir, 'acme.json');
  await fs.mkdir(leDir, { recursive: true });

  // Ownership best-effort — chown preserves the mode. No-op on entries if empty.
  await fs.chown(leDir, TRAEFIK_RUN_UID, TRAEFIK_RUN_GID).catch(() => {});
  for (const entry of await fs.readdir(leDir)) {
    await fs.chown(path.join(leDir, entry), TRAEFIK_RUN_UID, TRAEFIK_RUN_GID).catch(() => {});
  }
  await fs.chmod(leDir, 0o700).catch(() => {}); // directory only, never recursive

  // acme.json treatment is MASTER-only. Dispatchers have an empty /letsencrypt.
  if (role !== 'MASTER') return;

  await fs.chmod(acmeFile, 0o600).catch(() => {}); // re-affirm 600 if present
  try {
    const st = await fs.stat(acmeFile);
    const mode = st.mode & 0o777;
    if (mode !== 0o600 || st.uid !== TRAEFIK_RUN_UID) {
      throw new Error(
        `[A3/NONROOT] acme.json must be 600 and owned by uid ${TRAEFIK_RUN_UID} ` +
        `(got mode ${mode.toString(8)}, uid ${st.uid}) — aborting start to avoid ` +
        `Let's Encrypt re-issuance`
      );
    }
  } catch (e: unknown) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; // no acme.json yet (first issuance) → OK
    throw e;
  }
}
