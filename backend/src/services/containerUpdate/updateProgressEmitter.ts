// SPDX-License-Identifier: AGPL-3.0-or-later
import { EventEmitter } from 'events';

export type UpdateStepName =
  | 'pulling' | 'stopping' | 'removing'
  | 'deploying' | 'verifying' | 'complete' | 'error' | 'rollback';

export type UpdateStepStatus = 'pending' | 'in_progress' | 'done' | 'error';

export interface UpdateProgressEvent {
  jobId: string;
  instanceId: string;
  step: UpdateStepName;
  status: UpdateStepStatus;
  message: string;
  detail?: string;
  timestamp: number;
}

export interface UpdateJob {
  jobId: string;
  instanceId: string;
  instanceName: string;
  startedAt: number;
  events: UpdateProgressEvent[];
  finished: boolean;
}

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes

class UpdateProgressEmitter extends EventEmitter {
  private jobs = new Map<string, UpdateJob>();

  /** Check if an instance already has an active (unfinished) job */
  hasActiveJob(instanceId: string): string | null {
    for (const [jobId, job] of this.jobs) {
      if (job.instanceId === instanceId && !job.finished) {
        return jobId;
      }
    }
    return null;
  }

  /** Create a new job for an instance. Returns null if one is already running. */
  createJob(instanceId: string, instanceName: string): UpdateJob | null {
    if (this.hasActiveJob(instanceId)) return null;

    const jobId = `update-${instanceId}-${Date.now()}`;
    const job: UpdateJob = {
      jobId,
      instanceId,
      instanceName,
      startedAt: Date.now(),
      events: [],
      finished: false,
    };
    this.jobs.set(jobId, job);
    this.cleanupOldJobs();
    return job;
  }

  /** Emit a progress event for a job */
  emitProgress(jobId: string, step: UpdateStepName, status: UpdateStepStatus, message: string, detail?: string): void {
    const job = this.jobs.get(jobId);
    if (!job) return;

    const event: UpdateProgressEvent = {
      jobId, instanceId: job.instanceId, step, status, message, detail, timestamp: Date.now(),
    };
    job.events.push(event);

    if (step === 'complete' || step === 'error') {
      job.finished = true;
    }

    this.emit('progress', event);
  }

  /** Get buffered events for a job (replay on SSE connect) */
  getJobEvents(jobId: string): UpdateProgressEvent[] {
    return this.jobs.get(jobId)?.events || [];
  }

  getJob(jobId: string): UpdateJob | undefined {
    return this.jobs.get(jobId);
  }

  private cleanupOldJobs(): void {
    const now = Date.now();
    for (const [jobId, job] of this.jobs) {
      if (job.finished && now - job.startedAt > JOB_TTL_MS) {
        this.jobs.delete(jobId);
      }
    }
  }
}

export const updateProgressEmitter = new UpdateProgressEmitter();
