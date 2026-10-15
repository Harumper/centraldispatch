// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2-bis — the scheduled backend TLS probe: what makes « probed » real for a fleet whose
 * services are never edited. Bounded and lazy: every hour it probes at most MAX_PER_SWEEP junctions, and only
 * those whose last result is missing or about to go stale (a day before `backendProbeFreshDays`), never one
 * attempted less than RETRY_MS ago (an unreachable backend is not hammered). Archived services are skipped.
 * Same probe, same SSRF guard, same point-in-time persistence as the save trigger (junctionProbe.ts).
 */
import cron from 'node-cron';
import prisma from '../../config/database.js';
import { probeJunctions, type JunctionProbeDeps } from '../backendProbe/junctionProbe.js';
import { probeBackendTls } from '../backendProbe/backendTlsProbe.js';

export const SWEEP_CRON = '23 * * * *';
export const MAX_PER_SWEEP = 50;
export const RETRY_MS = 6 * 3_600_000;
const DAY_MS = 86_400_000;

interface SweepJunction { id: string; port: number; tlsProbedAt: Date | null; tlsProbeAttemptAt: Date | null; backend: { host: string }; verifyServerName?: string | null; verifyAnchor?: { pem: string } | null }

/** Due: never probed, or the result goes stale within a day — and not attempted in the last RETRY_MS. */
export function dueForSweep(j: Pick<SweepJunction, 'tlsProbedAt' | 'tlsProbeAttemptAt'>, freshDays: number, now: Date): boolean {
  const refreshAfter = Math.max(freshDays - 1, 0) * DAY_MS;
  const stale = !j.tlsProbedAt || now.getTime() - j.tlsProbedAt.getTime() >= refreshAfter;
  const resting = !!j.tlsProbeAttemptAt && now.getTime() - j.tlsProbeAttemptAt.getTime() < RETRY_MS;
  return stale && !resting;
}

export async function runBackendProbeSweep(freshDays: number, deps: JunctionProbeDeps = { probe: probeBackendTls, now: () => new Date() }): Promise<number> {
  const now = deps.now();
  const junctions = await prisma.serviceBackend.findMany({
    where: { service: { archivedAt: null } },
    select: { id: true, port: true, tlsProbedAt: true, tlsProbeAttemptAt: true, verifyServerName: true, verifyAnchor: { select: { pem: true } }, backend: { select: { host: true } } },
    orderBy: [{ tlsProbedAt: { sort: 'asc', nulls: 'first' } }],
  }) as SweepJunction[];
  const due = junctions.filter((j) => dueForSweep(j, freshDays, now)).slice(0, MAX_PER_SWEEP);
  await probeJunctions(due, now, deps);
  if (due.length) console.log(`[BackendTlsProbe] sweep: ${due.length} junction(s) probed`);
  return due.length;
}

// --- schedule (driven by AppSettings, applied by schedulerService) ---
let task: ReturnType<typeof cron.schedule> | null = null;
let current: { enabled: boolean; freshDays: number } | null = null;

export function applyBackendProbeSchedule(s: { backendProbeEnabled: boolean; backendProbeFreshDays: number }): void {
  const want = { enabled: s.backendProbeEnabled, freshDays: s.backendProbeFreshDays };
  if (current && current.enabled === want.enabled && current.freshDays === want.freshDays) return;
  stopBackendProbeSweep();
  if (want.enabled) {
    task = cron.schedule(SWEEP_CRON, async () => {
      try { await runBackendProbeSweep(want.freshDays); } catch (error) { console.error('[Scheduler] Backend TLS probe sweep error:', error instanceof Error ? error.message : String(error)); }
    });
    console.log(`Scheduler: Backend TLS probe sweep hourly (stale after ${want.freshDays} day(s), ${MAX_PER_SWEEP} max per run)`);
  } else {
    console.log('Scheduler: Backend TLS probe sweep disabled');
  }
  current = want;
}
export function stopBackendProbeSweep(): void { if (task) { task.stop(); task = null; } }
