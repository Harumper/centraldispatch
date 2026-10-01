import prisma from '../../config/database.js';
import Docker from 'dockerode';
import { logError } from '../errorLogService.js';
import { checkContainerUpdate } from './imageDigestService.js';
import { TRAEFIK_IMAGE, findContainerByName as findExact } from '../traefik/dockerClient.js';
import { resolveTargetImageOrNull } from './scheduledCheck.js';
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
const findContainerByName = (name: string) => findExact(name, { client: docker });

/** Best-effort force-remove of a container by exact name. */
async function removeContainerByName(name: string): Promise<void> {
  try {
    const info = await findContainerByName(name);
    if (info) await docker.getContainer(info.Id).remove({ force: true });
  } catch { /* best-effort */ }
}

/** Verification window for a recreated container. Override via env for slow hosts. */
const UPDATE_VERIFY_TIMEOUT_MS = Number(process.env.UPDATE_VERIFY_TIMEOUT_MS) || 60000;
const VERIFY_POLL_MS = 2000;
/** Consecutive stable polls (running + unchanged RestartCount) required for success. */
const STABLE_POLLS_REQUIRED = 3;

interface ContainerRuntimeState { id: string; status: string; restartCount: number; }

/** Inspect a container by exact name → its runtime state, or null if absent. */
async function inspectState(name: string): Promise<ContainerRuntimeState | null> {
  const info = await findContainerByName(name);
  if (!info) return null;
  try {
    const d = await docker.getContainer(info.Id).inspect();
    // Docker inspect exposes RestartCount at the TOP level (not under State).
    return { id: info.Id, status: d.State?.Status ?? 'unknown', restartCount: d.RestartCount ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Internal dispatchers expose Traefik's /ping (staticConfigGenerator). Ask Traefik
 * itself whether it is serving, from inside the container via `traefik healthcheck`
 * — no published port or shared network needed. True only on a clean exit 0.
 */
async function pingHealthy(containerId: string): Promise<boolean> {
  try {
    const exec = await docker.getContainer(containerId).exec({
      Cmd: ['traefik', 'healthcheck', '--ping'],
      AttachStdout: false,
      AttachStderr: false
    });
    await exec.start({});
    for (let i = 0; i < 10; i++) {
      const info = await exec.inspect();
      if (!info.Running) return info.ExitCode === 0;
      await new Promise(r => setTimeout(r, 300));
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Wait for a recreated container to be genuinely HEALTHY, not merely "running".
 *
 * RestartPolicy is `unless-stopped`, so a crashing Traefik AUTO-RESTARTS: an
 * instantaneous "running" proves nothing. Success therefore requires the container
 * to stay `running` with a STABLE RestartCount (no crash-loop) across several
 * consecutive polls. A RestartCount that RISES during the window is a crash-loop →
 * failure, even while the instantaneous state is "running". For internal dispatchers
 * we additionally confirm Traefik is actually serving via /ping (running alone is
 * not enough). Returns true only on genuine health; false on timeout or crash-loop.
 */
async function waitForHealthy(
  name: string,
  opts: { expectPing: boolean; timeoutMs?: number; pollMs?: number }
): Promise<boolean> {
  const timeoutMs = opts.timeoutMs ?? UPDATE_VERIFY_TIMEOUT_MS;
  const pollMs = opts.pollMs ?? VERIFY_POLL_MS;
  const deadline = Date.now() + timeoutMs;

  let baselineRestarts: number | null = null;
  let stable = 0;

  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, pollMs));
    const state = await inspectState(name);
    if (!state) { stable = 0; continue; }

    // Capture the reference RestartCount on first sighting; a later increase means
    // the container crashed and was auto-restarted → crash-loop → fail immediately.
    if (baselineRestarts === null) baselineRestarts = state.restartCount;
    if (state.restartCount > baselineRestarts) return false;

    if (state.status !== 'running') { stable = 0; continue; }

    // For internal dispatchers, "running" is not enough — confirm it serves.
    if (opts.expectPing && !(await pingHealthy(state.id))) { stable = 0; continue; }

    if (++stable >= STABLE_POLLS_REQUIRED) return true;
  }
  return false;
}


type InstanceRow = { id: string; name: string; containerName: string };

/**
 * Stop + preserve (rename -rollback) the running container, deploy a fresh one and
 * verify it; on any failure restore the preserved container so the instance is never
 * left down. Shared by Update (after a pull) and Recreate (same image, no pull).
 */
async function swapWithRollback(
  instance: InstanceRow,
  container: Docker.Container,
  state: string,
  isInternalDispatcher: boolean,
  emit: ProgressCallback
): Promise<void> {
    const rollbackName = `${instance.containerName}-rollback`;
    // Drop any stale rollback container left by a prior failed run.
    await removeContainerByName(rollbackName);

    // Step 2: Stop the old container
    if (state === 'running') {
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
      await traefikService.deployInstance(instance.id);
      emit('deploying', 'done', 'Instance redeployed');

      emit('verifying', 'in_progress', 'Verifying container health...');
      if (!(await waitForHealthy(instance.containerName, { expectPing: isInternalDispatcher }))) {
        throw new Error('Verification failed: container did not become healthy after deploy');
      }
      emit('verifying', 'done', 'Container is healthy');
    } catch (deployError) {
      emit('rollback', 'in_progress', 'Deploy failed — restoring previous container…');
      await removeContainerByName(instance.containerName);
      try {
        const old = docker.getContainer(rollbackName);
        await old.rename({ name: instance.containerName });
        await old.start();
        // Confirm the restored container actually comes back (a resolved start()
        // is not proof it stays up). Lighter than the deploy check: running +
        // stability, no /ping — the old image was known-good.
        if (!(await waitForHealthy(instance.containerName, { expectPing: false, timeoutMs: 30000 }))) {
          throw new Error('restored container did not become healthy');
        }
        emit('rollback', 'done', 'Previous container restored — service preserved');
      } catch (rbErr) {
        // Restore failed → the instance may be DOWN. Persist a CRITICAL error (not
        // just a transient SSE event) so the breakage is never silent.
        const rbMsg = (rbErr as Error).message || String(rbErr);
        emit('rollback', 'error', `Restore failed: ${rbMsg}`);
        await logError({
          service: 'containerUpdate',
          operation: 'rollback',
          error: rbErr,
          severity: 'CRITICAL',
          instanceId: instance.id,
          instanceName: instance.name,
          metadata: { containerName: instance.containerName, phase: 'restore-after-failed-deploy' }
        });
      }
      throw new Error(`Deploy failed: ${(deployError as Error).message}`);
    }

    // Success — drop the preserved rollback container.
    await removeContainerByName(rollbackName);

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
  // Internal dispatchers expose /ping (staticConfigGenerator) → verify serving, not
  // just running. Masters/standalone have no ping → running + stability is the check.
  const isInternalDispatcher = instance.role === 'DISPATCHER' && !!instance.parentId;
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

    // The image the recreate will actually deploy (AppSettings.traefikImage).
    // Resolved BEFORE the pre-flight: comparing the running tag against itself
    // answered "up to date" forever after a global image change.
    const targetImage = (await resolveTargetImageOrNull()) ?? imageName;

    // Pre-flight: check if update is needed (running image vs TARGET tag, Lot D comparator)
    emit('pulling', 'in_progress', 'Checking for updates...');
    try {
      const checkResult = await checkContainerUpdate(containerInfo.Id, targetImage);
      if (checkResult && !checkResult.updateAvailable) {
        emit('complete', 'done', `Already up to date — ${targetImage} is the latest version`);
        return { success: true };
      }
    } catch {
      // If check fails, proceed with update anyway
      console.log('[ContainerUpdate] Pre-flight check failed, proceeding with update');
    }

    // Step 1: Pull the image the recreate will actually use, BEFORE removing the
    // old container — so a pull failure aborts without taking the instance down.
    emit('pulling', 'in_progress', `Pulling image: ${targetImage}`);
    await pullLatestImage(targetImage, (event) => {
      if (event.id && event.status) {
        emit('pulling', 'in_progress', `Pulling image: ${targetImage}`, `${event.id}: ${event.status} ${event.progress || ''}`);
      }
    });
    emit('pulling', 'done', `Image pulled: ${targetImage}`);

    await swapWithRollback(instance, container, containerInfo.State, isInternalDispatcher, emit);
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


/**
 * Recreate a Traefik instance with the SAME image and the current configuration — the
 * action the B4 "static configuration changed" banner needs. Differences from Update:
 * no pre-flight digest check (an up-to-date image must NOT prevent the recreate), no
 * pull. Downtime is minimised: the config is regenerated and the image's local presence
 * verified BEFORE the running container is touched, so the gap is only the swap itself.
 */
async function recreateInstanceWithProgress(
  instanceId: string,
  onProgress?: ProgressCallback
): Promise<{ success: boolean }> {
  const instance = await prisma.traefikInstance.findUnique({ where: { id: instanceId } });
  if (!instance) throw new Error(`Instance ${instanceId} not found`);
  const emit = onProgress || (() => {});
  const isInternalDispatcher = instance.role === 'DISPATCHER' && !!instance.parentId;
  console.log(`[ContainerUpdate] Recreating instance (same image): ${instance.name}`);
  try {
    const containerInfo = await findContainerByName(instance.containerName);
    if (!containerInfo) throw new Error(`Container ${instance.containerName} not found — deploy it first`);
    const container = docker.getContainer(containerInfo.Id);

    // The image the recreate will use must already be local: never pull here.
    const targetImage = (await resolveTargetImageOrNull()) ?? (await container.inspect()).Config?.Image ?? TRAEFIK_IMAGE;
    emit('pulling', 'in_progress', `Checking local image ${targetImage}`);
    try { await docker.getImage(targetImage).inspect(); } catch {
      throw new Error(`Image ${targetImage} is not present locally — run Update to pull it first`);
    }
    emit('pulling', 'done', `Current image kept: ${targetImage} (no pull)`);

    // Prepare everything that can be prepared while the old container still serves.
    const traefikService = (await import('../traefikService.js')).default;
    await traefikService.generateConfig(instanceId);

    await swapWithRollback(instance, container, containerInfo.State, isInternalDispatcher, emit);
    emit('complete', 'done', `Instance ${instance.name} recreated with the current configuration`);
    return { success: true };
  } catch (error: unknown) {
    const errorMsg = (error as Error).message || String(error);
    emit('error', 'error', `Recreate failed: ${errorMsg}`);
    console.error(`[ContainerUpdate] Failed to recreate instance ${instance.name}:`, error);
    await logError({ service: 'containerUpdate', operation: 'recreate', error, severity: 'ERROR', instanceId: instance.id, instanceName: instance.name, metadata: { containerName: instance.containerName } }).catch(() => {});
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

export { pullLatestImage, updateInstance, updateInstanceWithProgress, recreateInstanceWithProgress, waitForHealthy };
