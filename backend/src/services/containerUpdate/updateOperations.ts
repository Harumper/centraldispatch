import { PrismaClient } from '@prisma/client';
import Docker from 'dockerode';
import { logError } from '../errorLogService.js';

const prisma = new PrismaClient();
const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * Pull the latest image for a container from the registry.
 */
interface PullProgressEvent {
  status: string;
  id?: string;
  progress?: string;
  progressDetail?: Record<string, unknown>;
}

async function pullLatestImage(imageName: string): Promise<PullProgressEvent[]> {
  return new Promise((resolve, reject) => {
    docker.pull(imageName, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) {
        return reject(err);
      }

      docker.modem.followProgress(stream, (err: Error | null, output: PullProgressEvent[]) => {
        if (err) {
          return reject(err);
        }
        resolve(output);
      });
    });
  });
}

/**
 * Update a single Traefik instance by pulling the latest image,
 * stopping/removing the old container, and re-deploying.
 */
async function updateInstance(instanceId: string): Promise<{ success: boolean }> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  console.log(`[ContainerUpdate] Updating instance: ${instance.name}`);

  try {
    // Get the container
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error(`Container ${instance.containerName} not found`);
    }

    const containerInfo = containers[0];
    const container = docker.getContainer(containerInfo.Id);

    // Get the actual image name (containerInfo.Image can be a sha256 digest)
    const containerDetails = await container.inspect();
    const imageName = containerDetails.Config?.Image || containerInfo.Image || 'traefik:latest';
    console.log(`[ContainerUpdate] Pulling latest image: ${imageName}`);
    await pullLatestImage(imageName);

    // Stop the container
    if (containerInfo.State === 'running') {
      console.log(`[ContainerUpdate] Stopping container: ${instance.containerName}`);
      await container.stop();
    }

    // Remove the old container
    console.log(`[ContainerUpdate] Removing old container: ${instance.containerName}`);
    await container.remove();

    // Import traefikService dynamically to avoid circular dependency
    const traefikServiceModule = await import('../traefikService.js');
    const traefikService = traefikServiceModule.default;

    // Re-deploy the instance
    console.log(`[ContainerUpdate] Re-deploying instance: ${instance.name}`);
    await traefikService.deployInstance(instanceId);

    // Log the update
    await prisma.containerUpdateLog.create({
      data: {
        instanceId: instance.id,
        instanceName: instance.name,
        currentImage: imageName,
        currentDigest: null,
        newDigest: null,
        updateAvailable: true,
        updateApplied: true,
        success: true,
        appliedAt: new Date()
      }
    });

    // Update config tracking
    await prisma.containerUpdateConfig.update({
      where: { id: 'default' },
      data: { lastUpdateAt: new Date() }
    });

    console.log(`[ContainerUpdate] Successfully updated instance: ${instance.name}`);
    return { success: true };

  } catch (error: unknown) {
    console.error(`[ContainerUpdate] Failed to update instance ${instance.name}:`, error);

    await logError({
      service: 'containerUpdate',
      operation: 'updateInstance',
      error,
      severity: 'CRITICAL',
      instanceId: instance.id,
      instanceName: instance.name,
      metadata: { containerName: instance.containerName }
    });

    await prisma.containerUpdateLog.create({
      data: {
        instanceId: instance.id,
        instanceName: instance.name,
        currentImage: 'traefik:latest',
        updateAvailable: true,
        updateApplied: true,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      }
    });

    throw error;
  }
}

export { pullLatestImage, updateInstance };
