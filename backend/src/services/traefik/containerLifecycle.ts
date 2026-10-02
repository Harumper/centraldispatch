// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Container Lifecycle
 * Handles stopping, starting, updating Traefik instance containers,
 * and querying version information.
 */

import path from 'path';
import fs from 'fs/promises';
import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker, CONFIG_BASE_PATH, TRAEFIK_IMAGE, findContainerByName } from './dockerClient.js';
import type { InstanceForDeploy } from './composeGenerator.js';
import { getSettings } from '../appSettingsService.js';
import { evaluateStaticDrift, envFingerprint, hashText, type StaticDrift } from './staticDrift.js';
import { loadExtraCredentials } from './extraCredentials.js';

/** Result from stop/start operations */
interface LifecycleResult {
  success: boolean;
}

/** Instance container status */
interface InstanceStatus {
  status: string;
  containerId?: string;
  created?: number;
  ports?: Docker.Port[];
  /** Networks the container is actually attached to (cd-ctrl-*, cd-ext-*…). */
  networks?: string[];
  error?: string;
}

/** Desired static state vs what the container was created with (labels), legacy fallback on mtime. */
async function computeStaticDrift(instance: { id: string; role: string; parentId: string | null; containerName: string }, inspect: Docker.ContainerInspectInfo): Promise<StaticDrift> {
  const staticPath = path.join(CONFIG_BASE_PATH, instance.containerName, 'traefik.yml');
  const [content, stat, settings, withEps] = await Promise.all([
    fs.readFile(staticPath, 'utf-8').catch(() => null),
    fs.stat(staticPath).catch(() => null),
    getSettings().catch(() => null),
    prisma.traefikInstance.findUnique({ where: { id: instance.id }, select: { entryPoints: { select: { routingMode: true, certResolver: true } }, domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } } } }, children: { select: { domains: { select: { certMode: true, acmeCredentialId: true, acmeCredential: { select: { provider: true } } } } } } } }),
  ]);
  const ovhCredential = settings?.acmeCredentialId ? await prisma.dnsCredential.findUnique({ where: { id: settings.acmeCredentialId } }).catch(() => null) : null;
  const extraCredentials = withEps ? await loadExtraCredentials(withEps).catch(() => []) : [];
  const desiredEnvFingerprint = envFingerprint({ globalSettings: settings, ovhCredential, extraCredentials }, { role: instance.role, parentId: instance.parentId, entryPoints: withEps?.entryPoints ?? [], domains: withEps?.domains ?? [], children: withEps?.children ?? [] });
  return evaluateStaticDrift({
    labels: inspect.Config?.Labels,
    desiredStaticHash: content === null ? null : hashText(content),
    desiredEnvFingerprint,
    startedAt: inspect.State?.StartedAt,
    traefikYmlMtime: stat?.mtime ?? null,
  });
}

/** Update operation result */
interface UpdateResult {
  success: boolean;
  message: string;
}

/** Traefik version info */
interface TraefikVersionInfo {
  version: string | null;
  image?: string;
  imageId?: string;
  created?: string;
  status?: string;
  /** Networks the container is actually attached to (from inspect), not the vestigial dockerNetwork column. */
  networks?: string[];
  /** B4: is the running container's static config (traefik.yml, injected credential) behind the generated one? */
  staticConfig?: StaticDrift;
  error?: string;
}

/**
 * Stop a Traefik instance container
 * @param instanceId - The instance ID
 * @returns { success }
 */
export async function stopInstance(instanceId: string): Promise<LifecycleResult> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    // Exact-name match: Docker's `name` filter is a substring match and would
    // otherwise hit siblings (…-rollback, name-dynamic). all:false → only stop a
    // running container (a stopped one is a no-op, preserving prior behaviour).
    const info = await findContainerByName(instance.containerName, { client: docker, all: false });

    if (info) {
      const container: Docker.Container = docker.getContainer(info.Id);
      await container.stop();
    }

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to stop: ${message}`);
  }
}

/**
 * Remove the Docker container backing an instance — used on instance deletion.
 * Resolves by EXACT name (A4 helper, so siblings like `<name>-rollback` are
 * never hit). Semantics tuned for the delete flow:
 *  - container already gone  → no-op (warn + return), so a stale instance stays
 *    deletable;
 *  - container present       → graceful stop (if running) then remove WITHOUT
 *    force, so Traefik can drain in-flight connections; force is only a fallback
 *    if the graceful remove fails;
 *  - real Docker error       → THROWN, so the caller can abort before touching
 *    the DB and never leaves an orphaned container behind.
 * @param containerName - The instance's containerName
 * @returns { removed } — true if a container was stopped+removed, false if none existed
 */
export async function removeInstanceContainer(containerName: string): Promise<{ removed: boolean }> {
  const info = await findContainerByName(containerName, { client: docker });

  if (!info) {
    console.warn(`[Lifecycle] No container named ${containerName} to remove (already gone)`);
    return { removed: false };
  }

  const container: Docker.Container = docker.getContainer(info.Id);
  if (info.State === 'running') {
    await container.stop(); // graceful: let Traefik drain in-flight connections
  }
  try {
    await container.remove(); // no force: default path is a clean removal
  } catch (removeErr) {
    // Fallback only — a clean remove failed (e.g. still-terminating container).
    console.warn(`[Lifecycle] Graceful remove of ${containerName} failed, retrying with force: ${(removeErr as Error).message}`);
    await container.remove({ force: true });
  }
  console.log(`[Lifecycle] Removed container ${containerName}`);
  return { removed: true };
}

/**
 * Start a Traefik instance container
 * @param instanceId - The instance ID
 * @returns { success }
 */
export async function startInstance(instanceId: string): Promise<LifecycleResult> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    const info = await findContainerByName(instance.containerName, { client: docker });

    if (info) {
      const container: Docker.Container = docker.getContainer(info.Id);
      await container.start();
    } else {
      throw new Error('Container not found, deploy first');
    }

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to start: ${message}`);
  }
}

/**
 * Get the status of a Traefik instance container
 * @param instanceId - The instance ID
 * @returns { status, containerId?, created?, ports? }
 */
export async function getInstanceStatus(instanceId: string): Promise<InstanceStatus> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    const container = await findContainerByName(instance.containerName, { client: docker });

    if (!container) {
      return { status: 'NOT_DEPLOYED' };
    }

    return {
      status: container.State.toUpperCase(),
      containerId: container.Id,
      created: container.Created,
      ports: container.Ports,
      networks: Object.keys(container.NetworkSettings?.Networks ?? {})
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { status: 'ERROR', error: message };
  }
}

/**
 * Update a Traefik instance to the latest image version
 * @param instanceId - The instance ID
 * @param generateConfigFn - Callback to generate config (avoids circular dep)
 * @param createContainerFn - Callback to create container (avoids circular dep)
 * @returns { success, message }
 */
export async function updateInstance(
  instanceId: string,
  generateConfigFn: (id: string) => Promise<void>,
  createContainerFn: (instance: InstanceForDeploy, configPath: string) => Promise<Docker.Container>
): Promise<UpdateResult> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId },
    include: { config: true, entryPoints: true, domains: { select: { certMode: true } }, children: { select: { domains: { select: { certMode: true } } } } }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    // 1. Find the container (exact name match) and get its real image name
    const containerInfo = await findContainerByName(instance.containerName, { client: docker });

    if (!containerInfo) {
      throw new Error('Container not found, deploy first');
    }

    const container: Docker.Container = docker.getContainer(containerInfo.Id);

    // Get real image name from container inspect (avoids sha256 digest)
    const containerDetails = await container.inspect();
    const imageName: string = containerDetails.Config?.Image || containerInfo.Image || TRAEFIK_IMAGE;

    // 2. Pull the latest image
    console.log(`Pulling latest image ${imageName} for ${instance.containerName}...`);
    await new Promise<void>((resolve, reject) => {
      docker.pull(imageName, (err: Error | null, stream: NodeJS.ReadableStream) => {
        if (err) return reject(err);
        docker.modem.followProgress(stream, (err: Error | null) => {
          if (err) return reject(err);
          resolve();
        });
      });
    });

    // 3. Stop if running
    if (containerInfo.State === 'running') {
      console.log(`Stopping container ${instance.containerName}...`);
      await container.stop();
    }

    // 4. Remove the old container
    console.log(`Removing old container ${instance.containerName}...`);
    await container.remove();

    // 5. Regenerate config (this loads global settings and OVH credentials)
    console.log(`Regenerating config for ${instance.containerName}...`);
    await generateConfigFn(instanceId);

    // 6. Create new container with updated config and environment
    console.log(`Creating new container ${instance.containerName}...`);
    const configPath: string = path.join(CONFIG_BASE_PATH, instance.containerName);
    await createContainerFn(instance, configPath);

    // 7. Update status in database
    await prisma.traefikInstance.update({
      where: { id: instanceId },
      data: { status: 'RUNNING' }
    });

    console.log(`Container ${instance.containerName} updated successfully`);
    return {
      success: true,
      message: `Instance ${instance.name} updated to latest Traefik version`
    };
  } catch (error: unknown) {
    console.error('Update error:', error);

    // Try to update status to ERROR
    await prisma.traefikInstance.update({
      where: { id: instanceId },
      data: { status: 'ERROR' }
    }).catch((statusErr) => {
      console.error(`[Lifecycle] Failed to mark instance ${instanceId} as ERROR:`, statusErr);
    });

    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to update: ${message}`);
  }
}

/**
 * Get the Traefik version running in a container
 * @param instanceId - The instance ID
 * @returns { version, image?, imageId?, created?, status? }
 */
export async function getTraefikVersion(instanceId: string): Promise<TraefikVersionInfo> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    const containerInfo = await findContainerByName(instance.containerName, { client: docker });

    if (!containerInfo) {
      return { version: null, status: 'NOT_DEPLOYED', networks: [] };
    }

    const container: Docker.Container = docker.getContainer(containerInfo.Id);
    const inspect = await container.inspect();

    // Extract version from image tag
    const image: string = inspect.Config.Image;
    const imageInspect = await docker.getImage(image).inspect();

    // Get labels which often contain version info
    const labels: Record<string, string> = imageInspect.Config?.Labels || {};
    const version: string = labels['org.opencontainers.image.version'] ||
                    image.split(':')[1] ||
                    'unknown';

    return {
      version,
      image: inspect.Config.Image,
      imageId: inspect.Image,
      created: inspect.Created,
      status: containerInfo.State.toUpperCase(),
      networks: Object.keys(inspect.NetworkSettings?.Networks ?? {}),
      staticConfig: await computeStaticDrift(instance, inspect)
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { version: null, error: message };
  }
}
