// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Compose Generator
 * Generates docker-compose.yml structures and creates Docker containers
 * for Traefik instances via Dockerode.
 */

import path from 'path';
import { HOST_CONFIG_PATH, controlNetworkName } from './dockerClient.js';
import { instanceBinds } from './instanceMounts.js';
import { resolveTraefikImage } from '../appSettingsService.js';
import { composePorts } from './portBindings.js';
import { buildDnsEnvVars } from './dnsEnvVars.js';
import type { InstanceCertScope } from './acmeModes.js';
import type { DnsCredentialLike } from './emissionCredentials.js';
import { masterHaHooks } from '../../eeRegistry.js';

// Q1 extraction: same public surface as before, served by the dedicated modules.
export { envForCredential, buildDnsEnvVars } from './dnsEnvVars.js';
export { createContainer, ensureImagePulled, ensureLetsencryptOwnership } from './containerCreator.js';

// A3/NONROOT: UID/GID non-root des instances Traefik générées. Valeurs arbitraires
// hors plage système ; l'image officielle traefik n'a pas d'utilisateur dédié.
export const TRAEFIK_RUN_UID = 2000;
export const TRAEFIK_RUN_GID = 2000;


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
    /** Lot 2: CD_FILES → the Master serves CD's certificates (no resolver, no credential, no /letsencrypt). */
    masterTlsSource?: string | null;
    [key: string]: unknown;
  } | null;
  /** Hub credential (settings) — any provider since L2. */
  ovhCredential?: OvhCredential | null;
  /** Direct-emission credentials of domains in scope (L3). */
  extraCredentials?: OvhCredential[] | null;
  /** Lot 5: a terminating Dispatcher's env (broker identity, private ACME CA) — dispatcherTls/dispatcherEnv.ts. */
  dispatcherEnv?: string[] | null;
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
  // Host port N → container port N, where the static config makes Traefik listen (portBindings).
  const ports: string[] = composePorts(masterHaHooks()?.withHaPorts(instance, credentialContext.globalSettings) ?? instance);

  // Lot C2: names only — this file (on disk) and the config preview never carry a credential or the
  // broker secret; the container itself is created with the real values (containerCreator.ts).
  const environment: string[] = buildDnsEnvVars(credentialContext, instance).map((e) => e.split('=')[0]);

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
    // FEAT-CUSTOMCFG Master dynamic DIRECTORY (fsnotify on a volume); C4 /certs Master-only;
    // lot 2: no /letsencrypt for a Master serving CD's certificates (instanceMounts.ts).
    volumes: instanceBinds(instance, hostPath, credentialContext.globalSettings),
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
