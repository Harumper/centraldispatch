// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Auto-update bulk job
// runAutoUpdates() can recreate several containers sequentially (one per opt-in
// instance), each taking seconds to a minute. Running it inside an HTTP request
// would hold the connection open long enough to hit nginx's proxy timeout (the
// same 504 we fixed on /check). So the manual trigger starts a background job and
// returns 202 + jobId immediately; the client polls the status endpoint.
// The per-instance SSE progress emitter is keyed by a single instanceId and does
// not model a bulk run, hence this small dedicated tracker with polling.
//
// Two targets share this job (same engine, same sequential loop, same polling):
//  - 'opt-in' (default): the Lot B AND-gate (master switch + opt-in + window).
//  - 'all-available': the manual "update all". Only instances the scan reports as
//    update-available; master switch, opt-in and maintenance window are lifted
//    (explicit manual action) — the ONLY guards lifted, audit-logged as
//    CONTAINER_UPDATE_ALL with the targeted instances before any recreate.
// ===========================================

import { runAutoUpdates } from '../containerUpdateService.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import type { RunTarget } from './scheduledCheck.js';

export interface AutoUpdateJobState {
  jobId: string;
  target: RunTarget;
  status: 'running' | 'done' | 'error';
  processed: number;
  total: number;
  updated: number;
  current: string | null;
  /** Names of the instances selected by the scan (known once the scan is done). */
  targets: string[];
  error: string | null;
  startedAt: number;
}

export interface StartAutoUpdatesOptions {
  target?: RunTarget;
  userId?: string | null;
}

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const jobs = new Map<string, AutoUpdateJobState>();
let activeJobId: string | null = null; // at most one bulk run at a time, whatever the target

function cleanupOldJobs(): void {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.status !== 'running' && now - job.startedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}

async function auditUpdateAll(state: AutoUpdateJobState, userId: string | null, targets: Array<{ instanceId: string; instanceName: string }>): Promise<void> {
  await logAudit({
    action: AuditAction.UPDATE,
    category: AuditCategory.TRAEFIK,
    resourceType: 'CONTAINER_UPDATE_ALL',
    resourceId: state.jobId,
    resourceName: targets.map((t) => t.instanceName).join(', ') || '(none)',
    newState: { target: state.target, instances: targets },
    message: `Manual "update all": ${targets.length} instance(s) with an update available; master switch, opt-in and maintenance window ignored`,
    userId
  });
}

/**
 * Start a background update run. Idempotent while one is active: a concurrent
 * request gets the same jobId with alreadyRunning=true instead of a second run.
 */
export function startAutoUpdatesJob(options: StartAutoUpdatesOptions = {}): { jobId: string; alreadyRunning: boolean } {
  if (activeJobId && jobs.get(activeJobId)?.status === 'running') {
    return { jobId: activeJobId, alreadyRunning: true };
  }
  cleanupOldJobs();

  const target: RunTarget = options.target ?? 'opt-in';
  const jobId = `auto-updates-${Date.now()}`;
  const state: AutoUpdateJobState = {
    jobId, target, status: 'running', processed: 0, total: 0, updated: 0, current: null, targets: [], error: null, startedAt: Date.now()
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
      }, {
        target,
        onTargets: async (targets) => {
          state.targets = targets.map((t) => t.instanceName);
          state.total = targets.length;
          if (target === 'all-available') await auditUpdateAll(state, options.userId ?? null, targets);
        }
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
