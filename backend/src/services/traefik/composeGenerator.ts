/**
 * Compose Generator
 * Generates docker-compose.yml structures and creates Docker containers
 * for Traefik instances via Dockerode.
 */

import path from 'path';
import Docker from 'dockerode';
import { decrypt } from '../../utils/encryption.js';
import { docker, HOST_CONFIG_PATH, HOST_CERTS_PATH } from './dockerClient.js';
import { resolveTraefikImage } from '../appSettingsService.js';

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

/** Instance from Prisma with config and entryPoints relations */
export interface InstanceForDeploy {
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
  }>;
}

/** OVH credential (decrypted fields) */
export interface OvhCredential {
  endpoint: string;
  appKey: string;
  appSecret: string;
  consumerKey: string;
}

/** Credential context for DNS challenge environment variables */
export interface CredentialContext {
  globalSettings?: {
    acmeChallengeType?: string;
    [key: string]: unknown;
  } | null;
  ovhCredential?: OvhCredential | null;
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
 * Build DNS challenge environment variables from credential context.
 * Decrypts OVH credentials before including them.
 */
function buildDnsEnvVars(credentialContext: CredentialContext): string[] {
  const { globalSettings, ovhCredential } = credentialContext;
  const env: string[] = [];

  if (globalSettings?.acmeChallengeType === 'DNS' && ovhCredential) {
    env.push(`OVH_ENDPOINT=${ovhCredential.endpoint || 'ovh-eu'}`);
    env.push(`OVH_APPLICATION_KEY=${decrypt(ovhCredential.appKey)}`);
    env.push(`OVH_APPLICATION_SECRET=${decrypt(ovhCredential.appSecret)}`);
    env.push(`OVH_CONSUMER_KEY=${decrypt(ovhCredential.consumerKey)}`);
  }

  return env;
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
  credentialContext: CredentialContext = {}
): Promise<DockerComposeStructure> {
  const image: string = await resolveTraefikImage();
  const hostPath: string = path.join(HOST_CONFIG_PATH, instance.containerName);
  const isInternalOnly: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;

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
      ports.push(`${instance.dashboardPort}:8080`);
    }
  }

  // Publish the Prometheus metrics port (internal :8082) — also for internal
  // dispatchers, so the monitoring host can scrape each instance.
  if (instance.metricsPort) {
    ports.push(`${instance.metricsPort}:8082`);
  }

  const environment: string[] = buildDnsEnvVars(credentialContext);

  const serviceConfig: ComposeServiceConfig = {
    image,
    container_name: instance.containerName,
    restart: 'unless-stopped',
    expose: isInternalOnly ? ['80'] : undefined,
    ports: ports.length > 0 ? ports : undefined,
    environment: environment.length > 0 ? environment : undefined,
    // A1/EXP-01: the Docker socket is deliberately NOT mounted. It was dead
    // (0/12 instances use providers.docker — all providers.file), so removing it
    // breaks nothing. Docker discovery for the api stays via dockerproxy.
    volumes: [
      `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
      `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
      `${hostPath}/letsencrypt:/letsencrypt`,
      `${HOST_CERTS_PATH}:/certs:ro`
    ],
    networks: ['traefik_network']
  };

  if (instance.dockerEnabled && instance.dockerNetwork && instance.dockerNetwork !== 'traefik_network') {
    serviceConfig.networks.push(instance.dockerNetwork);
  }

  // Remove undefined keys
  Object.keys(serviceConfig).forEach((key: string) => {
    if (serviceConfig[key] === undefined) delete serviceConfig[key];
  });

  const networksConfig: Record<string, { external: boolean }> = {
    traefik_network: { external: true }
  };

  if (instance.dockerEnabled && instance.dockerNetwork && instance.dockerNetwork !== 'traefik_network') {
    networksConfig[instance.dockerNetwork] = { external: true };
  }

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
  credentialContext: CredentialContext = {}
): Promise<Docker.Container> {
  const image: string = await resolveTraefikImage();
  const hostPath: string = path.join(HOST_CONFIG_PATH, instance.containerName);
  const isInternalOnly: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;

  // Build exposed ports and port bindings
  const ExposedPorts: Record<string, Record<string, never>> = {};
  const PortBindings: Record<string, Array<{ HostPort: string }>> = {};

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
    PortBindings['8080/tcp'] = [{ HostPort: instance.dashboardPort.toString() }];
  }

  // Prometheus metrics port (also for internal dispatchers).
  if (instance.metricsPort) {
    ExposedPorts['8082/tcp'] = {};
    PortBindings['8082/tcp'] = [{ HostPort: instance.metricsPort.toString() }];
  }

  const Env: string[] = buildDnsEnvVars(credentialContext);

  const containerConfig: Docker.ContainerCreateOptions = {
    Image: image,
    name: instance.containerName,
    ExposedPorts,
    Env: Env.length > 0 ? Env : undefined,
    HostConfig: {
      // A1/EXP-01: Docker socket deliberately NOT bound (dead — all instances
      // use providers.file). Removing it breaks nothing; the api keeps dockerproxy.
      Binds: [
        `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
        `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
        `${hostPath}/letsencrypt:/letsencrypt`,
        `${HOST_CERTS_PATH}:/certs:ro`
      ],
      RestartPolicy: { Name: 'unless-stopped' },
      NetworkMode: 'traefik_network'
    }
  };

  if (Object.keys(PortBindings).length > 0) {
    containerConfig.HostConfig!.PortBindings = PortBindings;
  }

  // Pull the image first so creation never fails on a missing local image.
  await ensureImagePulled(image);

  const container: Docker.Container = await docker.createContainer(containerConfig);

  await container.start();
  return container;
}
