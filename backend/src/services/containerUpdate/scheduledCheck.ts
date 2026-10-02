// SPDX-License-Identifier: AGPL-3.0-or-later
import prisma from '../../config/database.js';
import Docker from 'dockerode';
import {
  notifyContainerUpdateAvailable,
  notifyContainerUpdated
} from '../notificationService.js';
import { checkContainerUpdate } from './imageDigestService.js';
import { updateInstance } from './updateOperations.js';
import { TRAEFIK_IMAGE, findContainerByName } from '../traefik/dockerClient.js';
import { resolveTraefikImage } from '../appSettingsService.js';
import type { TraefikInstance } from '@prisma/client';
const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

interface UpdateConfig {
  enabled: boolean;
  autoUpdate: boolean;
  notifyOnAvailable?: boolean;
  notifyOnUpdate?: boolean;
  notifyOnFailure?: boolean;
  maintenanceWindowEnabled?: boolean;
  maintenanceWindowStart?: number;
  maintenanceWindowEnd?: number;
}

interface CheckAllResult {
  checked: number;
  updates: Array<{
    instanceId: string;
    instanceName: string;
    imageName: string;
    [key: string]: unknown;
  }>;
}

/**
 * Check if we're within the maintenance window.
 */
function isInMaintenanceWindow(config: UpdateConfig): boolean {
  if (!config.maintenanceWindowEnabled) {
    return true;
  }

  const now = new Date();
  const currentHour = now.getHours();

  const start = config.maintenanceWindowStart!;
  const end = config.maintenanceWindowEnd!;

  // Handle overnight window (e.g., 22:00 - 05:00)
  if (start > end) {
    return currentHour >= start || currentHour < end;
  }

  // Normal window (e.g., 02:00 - 05:00)
  return currentHour >= start && currentHour < end;
}

/**
 * Check all running instances for available updates.
 * Optionally auto-updates if configured and within maintenance window.
 */
type CheckOutcome =
  | {
      status: 'available';
      instanceId: string;
      instanceName: string;
      imageName: string;
      checkResult: Awaited<ReturnType<typeof checkContainerUpdate>>;
      /** Lot E: this (instance, remote digest) pair was already logged by an earlier scan. */
      alreadyNotified: boolean;
    }
  | { status: 'uptodate' }
  | { status: 'notfound' }
  | { status: 'error' };

/**
 * Run `fn` over `items` with bounded concurrency, preserving INPUT ORDER in the
 * returned array. `fn` handles its own errors; a thrown value is mapped via
 * `onThrow` so one item never rejects the whole batch (allSettled semantics).
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  onThrow: (item: T, error: unknown) => R
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch (error) {
        out[i] = onThrow(items[i], error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Resolve a single instance's digest and log the check. Handles its own errors
 * exactly as the previous inline loop did (console.error + skip), returning a
 * discriminated outcome. Side-effects (notify / auto-update) are deferred to a
 * sequential phase so they keep a stable order and never run recreates in parallel.
 */
/**
 * The image a recreate would actually deploy (AppSettings.traefikImage, else the
 * env default). Null when settings cannot be read: callers then compare against
 * the running tag (previous behaviour) instead of aborting the whole scan.
 */
async function resolveTargetImageOrNull(): Promise<string | null> {
  try {
    return await resolveTraefikImage();
  } catch (error: unknown) {
    console.warn('[ContainerUpdate] Could not resolve the target image, comparing against the running tag:', error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function checkOneInstance(instance: TraefikInstance, targetImage: string | null): Promise<CheckOutcome> {
  try {
    const containerInfo = await findContainerByName(instance.containerName, { client: docker });

    if (!containerInfo) {
      console.log(`[ContainerUpdate] Container not found for ${instance.name}`);
      return { status: 'notfound' };
    }

    // containerInfo.Image can be a sha256 digest — inspect to get the real image name
    const containerDetails = await docker.getContainer(containerInfo.Id).inspect();
    const imageName = containerDetails.Config?.Image || containerInfo.Image || TRAEFIK_IMAGE;

    // Compare the running image against the TARGET tag (what a recreate would
    // deploy), not against its own tag: after a global image change the old
    // comparison answered "up to date" forever. Same Lot D comparator.
    const checkResult = await checkContainerUpdate(containerInfo.Id, targetImage ?? imageName);

    // Lot E — notification dedup key = (instance, remote digest). A digest already
    // logged as available by an EARLIER scan was announced then; re-announcing it on
    // every scan is the daily-alert noise. Read BEFORE this scan's own log row is
    // written so the current check never counts as "seen before". A different
    // digest (a second re-push) has no prior row → it is announced as new.
    const alreadyNotified = checkResult.updateAvailable && !!checkResult.remoteDigest
      ? !!(await prisma.containerUpdateLog.findFirst({
          where: { instanceId: instance.id, newDigest: checkResult.remoteDigest, updateAvailable: true },
          select: { id: true }
        }))
      : false;

    // Log the check
    await prisma.containerUpdateLog.create({
      data: {
        instanceId: instance.id,
        instanceName: instance.name,
        currentImage: imageName,
        currentDigest: checkResult.localDigest,
        newDigest: checkResult.remoteDigest,
        updateAvailable: checkResult.updateAvailable,
        updateApplied: false
      }
    });

    if (checkResult.updateAvailable) {
      console.log(`[ContainerUpdate] Update available for ${instance.name}`);
      return { status: 'available', instanceId: instance.id, instanceName: instance.name, imageName, checkResult, alreadyNotified };
    }

    console.log(`[ContainerUpdate] ${instance.name} is up to date`);
    return { status: 'uptodate' };
  } catch (error: unknown) {
    console.error(`[ContainerUpdate] Error checking ${instance.name}:`, error);
    return { status: 'error' };
  }
}

async function scanForUpdates(config: UpdateConfig): Promise<CheckAllResult> {
  if (!config.enabled) {
    console.log('[ContainerUpdate] Update checking is disabled');
    return { checked: 0, updates: [] };
  }

  console.log('[ContainerUpdate] Starting update check for all instances');

  const instances = await prisma.traefikInstance.findMany({
    where: {
      status: 'RUNNING'
    }
  });

  // Phase 1: resolve every instance's digest in parallel (bounded concurrency),
  // preserving input order. The expensive part (2 Docker Hub calls per instance)
  // previously ran strictly sequentially and could exceed nginx's 60s timeout.
  const targetImage = await resolveTargetImageOrNull();
  const outcomes = await mapWithConcurrency(
    instances,
    4,
    (instance) => checkOneInstance(instance, targetImage),
    (instance, error): CheckOutcome => {
      console.error(`[ContainerUpdate] Error checking ${instance.name}:`, error);
      return { status: 'error' };
    }
  );

  // Collect available updates and notify. This function is STRICTLY read-only:
  // it never mutates a container. Applying updates lives in runAutoUpdates, which
  // no scan path ever calls — so a scan can never recreate a container.
  const results: CheckAllResult['updates'] = [];
  for (const outcome of outcomes) {
    if (outcome.status !== 'available') continue;

    results.push({
      instanceId: outcome.instanceId,
      instanceName: outcome.instanceName,
      imageName: outcome.imageName,
      ...outcome.checkResult
    });

    // Lot E: announce a digest once per instance. The `updates` list above stays
    // complete (UI pending list, runAutoUpdates targets); only the repeat alert is cut.
    if (config.notifyOnAvailable && !outcome.alreadyNotified) {
      await notifyContainerUpdateAvailable(outcome.instanceName, outcome.imageName, outcome.checkResult.remoteDigest);
    }
  }

  // Update last check time
  await prisma.containerUpdateConfig.update({
    where: { id: 'default' },
    data: { lastCheckAt: new Date() }
  });

  console.log(`[ContainerUpdate] Check complete. ${results.length} update(s) available.`);

  return {
    checked: instances.length,
    updates: results
  };
}

type AutoUpdateProgress = (processed: number, total: number, currentName: string) => void;

/**
 * Who a run may touch.
 *  - 'opt-in' (default): the Lot B AND-gate below — unchanged behaviour.
 *  - 'all-available': the manual "update all" — every instance the scan reports
 *    as update-available, ignoring master switch, opt-in and maintenance window.
 *    The ONLY guards lifted; still scan-driven (never recreates an up-to-date
 *    instance), still sequential, same engine (updateInstance → waitForHealthy →
 *    rollback). Callers audit-log it (see autoUpdateJob).
 */
type RunTarget = 'opt-in' | 'all-available';
interface RunAutoUpdatesOptions {
  target?: RunTarget;
  /** Called once with the selected instances, BEFORE any container is touched. */
  onTargets?: (targets: Array<{ instanceId: string; instanceName: string }>) => void | Promise<void>;
}

/**
 * Apply available updates. The ONLY container-mutating path, and never invoked by
 * a scan (the scheduled cron and the manual /check route call scanForUpdates).
 *
 * With target 'opt-in', selection is a STRICT AND-gate — an instance is updated
 * only if ALL hold:
 *   (a) the global master switch is on (config.autoUpdate);
 *   (b) the instance opted in (TraefikInstance.autoUpdate === true);
 *   (c) we are inside the maintenance window.
 * Neither switch acts alone: master-off does nothing even for opted-in instances,
 * and an opted-in instance does nothing while the master is off. Sequential in
 * scan order (never recreate dispatchers in parallel).
 */
async function runAutoUpdates(
  config: UpdateConfig, onProgress?: AutoUpdateProgress, options: RunAutoUpdatesOptions = {}
): Promise<{ updated: number; total: number }> {
  const manualAll = options.target === 'all-available';

  // (a) Global master switch. Off → nothing runs, whatever instances opted in.
  // Lifted for the explicit manual "update all" (audit-logged by the caller).
  if (!manualAll && !config.autoUpdate) return { updated: 0, total: 0 };

  // Both targets are scan-driven: only instances with an update available.
  const { updates } = await scanForUpdates(config);

  // (b) Per-instance opt-in: only instances explicitly flagged autoUpdate:true.
  const targets = manualAll ? updates : await keepOptIn(updates);
  const total = targets.length;
  await options.onTargets?.(targets.map((u) => ({ instanceId: u.instanceId, instanceName: u.instanceName })));

  let updated = 0;
  let processed = 0;
  for (const update of targets) {
    processed++;
    onProgress?.(processed, total, update.instanceName);

    // (c) Maintenance window (not for the manual "update all").
    if (!manualAll && !isInMaintenanceWindow(config)) continue;

    console.log(`[ContainerUpdate] Auto-updating ${update.instanceName}`);
    try {
      await updateInstance(update.instanceId);
      updated++;
      if (config.notifyOnUpdate) {
        await notifyContainerUpdated(update.instanceName, true);
      }
    } catch (updateError: unknown) {
      console.error(`[ContainerUpdate] Auto-update failed for ${update.instanceName}:`, updateError);
      if (config.notifyOnFailure) {
        await notifyContainerUpdated(update.instanceName, false, updateError instanceof Error ? updateError.message : String(updateError));
      }
    }
  }

  return { updated, total };
}

async function keepOptIn<T extends { instanceId: string }>(updates: T[]): Promise<T[]> {
  const optIn = new Set(
    (await prisma.traefikInstance.findMany({
      where: { status: 'RUNNING', autoUpdate: true },
      select: { id: true }
    })).map((i) => i.id)
  );
  return updates.filter((u) => optIn.has(u.instanceId));
}

export { scanForUpdates, runAutoUpdates, isInMaintenanceWindow, resolveTargetImageOrNull };
export type { RunTarget, RunAutoUpdatesOptions };
export type { AutoUpdateProgress };
export type { CheckAllResult, UpdateConfig };
