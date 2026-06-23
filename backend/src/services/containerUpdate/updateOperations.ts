import prisma from '../../config/database.js';
import Docker from 'dockerode';
import { logError } from '../errorLogService.js';
import { checkContainerUpdate } from './imageDigestService.js';
import { TRAEFIK_IMAGE } from '../traefik/dockerClient.js';
import { resolveTraefikImage } from '../appSettingsService.js';
const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

export interface PullProgressEvent {
  status: string;
  id?: string;
  progress?: string;
  progressDetail?: Record<string, unknown>;
}

export type ProgressCallback = (
  step: string,
  status: string,
  message: string,
  detail?: string
) => void;

/**
 * Pull the latest image, optionally streaming per-layer progress.
 */
async function pullLatestImage(
  imageName: string,
  onProgress?: (event: PullProgressEvent) => void
): Promise<PullProgressEvent[]> {
  return new Promise((resolve, reject) => {
    docker.pull(imageName, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) return reject(err);

      docker.modem.followProgress(
        stream,
        (err: Error | null, output: PullProgressEvent[]) => {
          if (err) return reject(err);
          resolve(output);
        },
        onProgress
      );
    });
  });
}

/**
 * Update a single Traefik instance with optional progress callbacks.
 * Includes rollback on deploy failure and health verification.
 */
async function updateInstanceWithProgress(
  instanceId: string,
  onProgress?: ProgressCallback
): Promise<{ success: boolean }> {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) throw new Error(`Instance ${instanceId} not found`);

  const emit = onProgress || (() => {});
  console.log(`[ContainerUpdate] Updating instance: ${instance.name}`);

  try {
    // Find the container
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error(`Container ${instance.containerName} not found`);
    }

    const containerInfo = containers[0];
    const container = docker.getContainer(containerInfo.Id);

    // Get the real image name (not sha256 digest)
    const containerDetails = await container.inspect();
    const imageName = containerDetails.Config?.Image || containerInfo.Image || TRAEFIK_IMAGE;

    // Pre-flight: check if update is needed
    emit('pulling', 'in_progress', 'Checking for updates...');
    try {
      const checkResult = await checkContainerUpdate(containerInfo.Id, imageName);
      if (checkResult && !checkResult.updateAvailable) {
        emit('complete', 'done', `Already up to date — ${imageName} is the latest version`);
        return { success: true };
      }
    } catch {
      // If check fails, proceed with update anyway
      console.log('[ContainerUpdate] Pre-flight check failed, proceeding with update');
    }

    // Step 1: Pull the image the recreate will actually use (resolved target,
    // which may differ from the running image), BEFORE removing the old
    // container — so a pull failure aborts without taking the instance down.
    const targetImage = await resolveTraefikImage();
    emit('pulling', 'in_progress', `Pulling image: ${targetImage}`);
    await pullLatestImage(targetImage, (event) => {
      if (event.id && event.status) {
        emit('pulling', 'in_progress', `Pulling image: ${targetImage}`, `${event.id}: ${event.status} ${event.progress || ''}`);
      }
    });
    emit('pulling', 'done', `Image pulled: ${targetImage}`);

    // Step 2: Stop
    if (containerInfo.State === 'running') {
      emit('stopping', 'in_progress', `Stopping container: ${instance.containerName}`);
      await container.stop();
      emit('stopping', 'done', 'Container stopped');
    } else {
      emit('stopping', 'done', 'Container was not running');
    }

    // Step 3: Remove
    emit('removing', 'in_progress', `Removing old container: ${instance.containerName}`);
    await container.remove();
    emit('removing', 'done', 'Old container removed');

    // Step 4: Deploy
    emit('deploying', 'in_progress', `Re-deploying instance: ${instance.name}`);
    const traefikServiceModule = await import('../traefikService.js');
    const traefikService = traefikServiceModule.default;

    try {
      await traefikService.deployInstance(instanceId);
    } catch (deployError) {
      emit('rollback', 'in_progress', 'Deploy failed. Attempting to redeploy with existing config...');
      try {
        await traefikService.deployInstance(instanceId);
        emit('rollback', 'done', 'Redeploy succeeded');
      } catch (rollbackError) {
        emit('rollback', 'error', `Redeploy also failed: ${(rollbackError as Error).message}`);
      }
      throw new Error(`Deploy failed: ${(deployError as Error).message}`);
    }
    emit('deploying', 'done', 'Instance redeployed');

    // Step 5: Verify health (check at 5s, then 10s)
    emit('verifying', 'in_progress', 'Waiting for container to start...');
    await new Promise(resolve => setTimeout(resolve, 5000));

    let postContainers = await docker.listContainers({
      filters: { name: [instance.containerName] }
    });
    if (postContainers.length === 0 || postContainers[0].State !== 'running') {
      emit('verifying', 'in_progress', 'Container not ready yet, waiting 5 more seconds...');
      await new Promise(resolve => setTimeout(resolve, 5000));
      postContainers = await docker.listContainers({
        filters: { name: [instance.containerName] }
      });
    }
    if (postContainers.length === 0 || postContainers[0].State !== 'running') {
      throw new Error('Verification failed: container is not running after deploy');
    }
    emit('verifying', 'done', 'Container is running and healthy');

    // Log the update
    await logUpdateSuccess(instance, imageName);

    emit('complete', 'done', `Instance ${instance.name} updated successfully`);
    return { success: true };

  } catch (error: unknown) {
    const errorMsg = (error as Error).message || String(error);
    emit('error', 'error', `Update failed: ${errorMsg}`);

    console.error(`[ContainerUpdate] Failed to update instance ${instance.name}:`, error);
    await logUpdateFailure(instance, error);
    throw error;
  }
}

/** Backwards-compatible wrapper (no progress) for scheduledCheck */
async function updateInstance(instanceId: string): Promise<{ success: boolean }> {
  return updateInstanceWithProgress(instanceId);
}

async function logUpdateSuccess(
  instance: { id: string; name: string },
  imageName: string
): Promise<void> {
  // Mark all pending check entries for this instance as applied
  await prisma.containerUpdateLog.updateMany({
    where: {
      instanceId: instance.id,
      updateAvailable: true,
      updateApplied: false
    },
    data: {
      updateApplied: true,
      appliedAt: new Date()
    }
  });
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
  await prisma.containerUpdateConfig.update({
    where: { id: 'default' },
    data: { lastUpdateAt: new Date() }
  });
  console.log(`[ContainerUpdate] Successfully updated instance: ${instance.name}`);
}

async function logUpdateFailure(
  instance: { id: string; name: string; containerName: string },
  error: unknown
): Promise<void> {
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
      currentImage: 'unknown',
      updateAvailable: true,
      updateApplied: true,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }
  });
}

export { pullLatestImage, updateInstance, updateInstanceWithProgress };
