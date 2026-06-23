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

/** Exact-name container lookup (Docker name filter is a substring match). */
async function findContainerByName(name: string) {
  const list = await docker.listContainers({ all: true, filters: { name: [name] } });
  return list.find(c => c.Names.some(n => n.replace(/^\//, '') === name)) || null;
}

/** Best-effort force-remove of a container by exact name. */
async function removeContainerByName(name: string): Promise<void> {
  try {
    const info = await findContainerByName(name);
    if (info) await docker.getContainer(info.Id).remove({ force: true });
  } catch { /* best-effort */ }
}

/** Poll up to ~10s for a container to be running. */
async function waitForRunning(name: string): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const info = await findContainerByName(name);
    if (info && info.State === 'running') return true;
  }
  return false;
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
    // Find the container (exact name match)
    const containerInfo = await findContainerByName(instance.containerName);
    if (!containerInfo) {
      throw new Error(`Container ${instance.containerName} not found`);
    }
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

    const rollbackName = `${instance.containerName}-rollback`;
    // Drop any stale rollback container left by a prior failed run.
    await removeContainerByName(rollbackName);

    // Step 2: Stop the old container
    if (containerInfo.State === 'running') {
      emit('stopping', 'in_progress', `Stopping container: ${instance.containerName}`);
      await container.stop();
      emit('stopping', 'done', 'Container stopped');
    } else {
      emit('stopping', 'done', 'Container was not running');
    }

    // Step 3: Preserve the old container (rename) instead of deleting it, so it
    // can be restored if the new one fails. It is stopped, so it holds no host
    // ports while the new container binds them.
    emit('removing', 'in_progress', 'Preserving previous container for rollback');
    await container.rename({ name: rollbackName });
    emit('removing', 'done', 'Previous container preserved');

    // Step 4 + 5: Deploy the new container and verify it runs. Any failure
    // rolls back to the preserved container so the instance is never left down.
    const traefikService = (await import('../traefikService.js')).default;
    try {
      emit('deploying', 'in_progress', `Re-deploying instance: ${instance.name}`);
      await traefikService.deployInstance(instanceId);
      emit('deploying', 'done', 'Instance redeployed');

      emit('verifying', 'in_progress', 'Waiting for container to start...');
      if (!(await waitForRunning(instance.containerName))) {
        throw new Error('Verification failed: container is not running after deploy');
      }
      emit('verifying', 'done', 'Container is running');
    } catch (deployError) {
      emit('rollback', 'in_progress', 'Deploy failed — restoring previous container…');
      await removeContainerByName(instance.containerName);
      try {
        const old = docker.getContainer(rollbackName);
        await old.rename({ name: instance.containerName });
        await old.start();
        emit('rollback', 'done', 'Previous container restored — service preserved');
      } catch (rbErr) {
        emit('rollback', 'error', `Restore failed: ${(rbErr as Error).message}`);
      }
      throw new Error(`Deploy failed: ${(deployError as Error).message}`);
    }

    // Success — drop the preserved rollback container.
    await removeContainerByName(rollbackName);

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
