// SPDX-License-Identifier: AGPL-3.0-or-later
import { updateProgressEmitter } from './updateProgressEmitter.js';
import { updateInstanceWithProgress, recreateInstanceWithProgress } from './updateOperations.js';
import type { UpdateStepName, UpdateStepStatus } from './updateProgressEmitter.js';
import { topologyEvents } from '../topologyEvents.js';

interface StartUpdateResult {
  jobId: string;
  message: string;
}

/**
 * Start an async update job for a Traefik instance.
 * Returns immediately with a jobId. The update runs in the background
 * and emits progress events via updateProgressEmitter.
 */
export type UpdateJobMode = 'update' | 'recreate';

export function startUpdateJob(instanceId: string, instanceName: string, mode: UpdateJobMode = 'update'): StartUpdateResult {
  const verb = mode === 'recreate' ? 'Recreate' : 'Update';
  // Check for already-running job
  const existingJobId = updateProgressEmitter.hasActiveJob(instanceId);
  if (existingJobId) {
    return {
      jobId: existingJobId,
      message: `${verb} already in progress for ${instanceName}`,
    };
  }

  // Create the job
  const job = updateProgressEmitter.createJob(instanceId, instanceName);
  if (!job) {
    throw new Error(`Cannot start ${verb.toLowerCase()} for ${instanceName}: concurrent update in progress`);
  }

  const { jobId } = job;

  // Fire-and-forget: run the update async
  runUpdate(jobId, instanceId, mode).catch((error) => {
    console.error(`[UpdateWorker] Unhandled error in job ${jobId}:`, error);
  });

  return {
    jobId,
    message: `${verb} started for ${instanceName}`,
  };
}

async function runUpdate(jobId: string, instanceId: string, mode: UpdateJobMode): Promise<void> {
  const run = mode === 'recreate' ? recreateInstanceWithProgress : updateInstanceWithProgress;
  try {
    await run(instanceId, (step, status, message, detail) => {
      updateProgressEmitter.emitProgress(
        jobId,
        step as UpdateStepName,
        status as UpdateStepStatus,
        message,
        detail
      );
    });
  } catch {
    // Error events are already emitted by updateInstanceWithProgress.
    // The job is marked as finished (error) by the emitter.
    // Nothing more to do here.
  } finally {
    // The container was swapped (or the swap rolled back) without a DB status write: notify the UI.
    topologyEvents.touch('TraefikInstance');
  }
}
