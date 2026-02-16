import { updateProgressEmitter } from './updateProgressEmitter.js';
import { updateInstanceWithProgress } from './updateOperations.js';
import type { UpdateStepName, UpdateStepStatus } from './updateProgressEmitter.js';

interface StartUpdateResult {
  jobId: string;
  message: string;
}

/**
 * Start an async update job for a Traefik instance.
 * Returns immediately with a jobId. The update runs in the background
 * and emits progress events via updateProgressEmitter.
 */
export function startUpdateJob(instanceId: string, instanceName: string): StartUpdateResult {
  // Check for already-running job
  const existingJobId = updateProgressEmitter.hasActiveJob(instanceId);
  if (existingJobId) {
    return {
      jobId: existingJobId,
      message: `Update already in progress for ${instanceName}`,
    };
  }

  // Create the job
  const job = updateProgressEmitter.createJob(instanceId, instanceName);
  if (!job) {
    throw new Error(`Cannot start update for ${instanceName}: concurrent update in progress`);
  }

  const { jobId } = job;

  // Fire-and-forget: run the update async
  runUpdate(jobId, instanceId).catch((error) => {
    console.error(`[UpdateWorker] Unhandled error in job ${jobId}:`, error);
  });

  return {
    jobId,
    message: `Update started for ${instanceName}`,
  };
}

async function runUpdate(jobId: string, instanceId: string): Promise<void> {
  try {
    await updateInstanceWithProgress(instanceId, (step, status, message, detail) => {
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
  }
}
