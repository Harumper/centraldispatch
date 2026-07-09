// ===========================================
// Auto-update bulk job
// runAutoUpdates() can recreate several containers sequentially (one per opt-in
// instance), each taking seconds to a minute. Running it inside an HTTP request
// would hold the connection open long enough to hit nginx's proxy timeout (the
// same 504 we fixed on /check). So the manual trigger starts a background job and
// returns 202 + jobId immediately; the client polls the status endpoint.
// The per-instance SSE progress emitter is keyed by a single instanceId and does
// not model a bulk run, hence this small dedicated tracker with polling.
// ===========================================

import { runAutoUpdates } from '../containerUpdateService.js';

export interface AutoUpdateJobState {
  jobId: string;
  status: 'running' | 'done' | 'error';
  processed: number;
  total: number;
  updated: number;
  current: string | null;
  error: string | null;
  startedAt: number;
}

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const jobs = new Map<string, AutoUpdateJobState>();
let activeJobId: string | null = null; // at most one bulk run at a time

function cleanupOldJobs(): void {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.status !== 'running' && now - job.startedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}

/**
 * Start a background auto-update run. Idempotent while one is active: a concurrent
 * request gets the same jobId with alreadyRunning=true instead of a second run.
 */
export function startAutoUpdatesJob(): { jobId: string; alreadyRunning: boolean } {
  if (activeJobId && jobs.get(activeJobId)?.status === 'running') {
    return { jobId: activeJobId, alreadyRunning: true };
  }
  cleanupOldJobs();

  const jobId = `auto-updates-${Date.now()}`;
  const state: AutoUpdateJobState = {
    jobId, status: 'running', processed: 0, total: 0, updated: 0, current: null, error: null, startedAt: Date.now()
  };
  jobs.set(jobId, state);
  activeJobId = jobId;

  // Fire-and-forget: the HTTP handler has already returned 202.
  void (async () => {
    try {
      const { updated, total } = await runAutoUpdates((processed, tot, currentName) => {
        state.processed = processed;
        state.total = tot;
        state.current = currentName;
      });
      state.updated = updated;
      state.total = total;
      state.current = null;
      state.status = 'done';
    } catch (error: unknown) {
      state.status = 'error';
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (activeJobId === jobId) activeJobId = null;
    }
  })();

  return { jobId, alreadyRunning: false };
}

export function getAutoUpdatesJob(jobId: string): AutoUpdateJobState | undefined {
  return jobs.get(jobId);
}
