/**
 * Container Lifecycle
 * Handles stopping, starting, updating Traefik instance containers,
 * and querying version information.
 */

import path from 'path';
import Docker from 'dockerode';
import prisma from '../../config/database.js';
import { docker, CONFIG_BASE_PATH, TRAEFIK_IMAGE } from './dockerClient.js';
import type { InstanceForDeploy } from './composeGenerator.js';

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
  error?: string;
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
    const containers = await docker.listContainers({
      filters: { name: [instance.containerName] }
    });

    if (containers.length > 0) {
      const container: Docker.Container = docker.getContainer(containers[0].Id);
      await container.stop();
    }

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to stop: ${message}`);
  }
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
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length > 0) {
      const container: Docker.Container = docker.getContainer(containers[0].Id);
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
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      return { status: 'NOT_DEPLOYED' };
    }

    const container = containers[0];
    return {
      status: container.State.toUpperCase(),
      containerId: container.Id,
      created: container.Created,
      ports: container.Ports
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
    include: { config: true, entryPoints: true }
  });

  if (!instance) {
    throw new Error('Instance not found');
  }

  try {
    // 1. Find the container and get its real image name
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error('Container not found, deploy first');
    }

    const containerInfo = containers[0];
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
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      return { version: null, status: 'NOT_DEPLOYED' };
    }

    const containerInfo = containers[0];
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
      status: containerInfo.State.toUpperCase()
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { version: null, error: message };
  }
}
