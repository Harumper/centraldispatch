// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the job queue between the API (writer) and the cert-manager (the only consumer). A row
 * per request, its outcome written back; the UI and the CLI read it. Claiming is a conditional
 * update (PENDING → RUNNING), so a second consumer — never expected — could not run a job twice.
 */
import type { CertJobKind, Prisma } from '@prisma/client';
import prisma from '../../config/database.js';

export const JOB_POLL_MS = 1_000;
/** A cert-manager that has not beaten for this long is considered down. */
export const HEARTBEAT_STALE_MS = 90_000;

export async function enqueueCertJob(kind: CertJobKind, payload: Record<string, unknown> = {}, requestedBy = 'system') {
  const job = await prisma.certJob.create({ data: { kind, payload: payload as Prisma.InputJsonValue, requestedBy } });
  console.log(`[CertJobs] ${kind} queued (${job.id}) by ${requestedBy}`);
  return job;
}

/** SYNC_TLS is idempotent: one pending request is enough, whoever asked. */
export async function requestTlsSync(requestedBy = 'system') {
  const pending = await prisma.certJob.findFirst({ where: { kind: 'SYNC_TLS', status: 'PENDING' } });
  return pending ?? enqueueCertJob('SYNC_TLS', {}, requestedBy);
}

export class CertJobFailedError extends Error {}

/** Wait for a job's outcome (the CLI, the agent's central issuance); throws on failure or timeout. */
export async function waitForJob(id: string, timeoutMs: number, pollMs = JOB_POLL_MS) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await prisma.certJob.findUniqueOrThrow({ where: { id } });
    if (job.status === 'DONE') return job;
    if (job.status === 'FAILED') throw new CertJobFailedError(`${job.kind} failed: ${job.error ?? 'unknown error'}`);
    if (Date.now() >= deadline) throw new CertJobFailedError(`${job.kind} still ${job.status} after ${Math.round(timeoutMs / 1000)} s — is the cert-manager running? (certsMaster status)`);
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

/** The cert-manager's state, and whether it is alive (a recent heartbeat). */
export async function certManagerState(now: Date = new Date()) {
  const s = await prisma.certManagerState.findUnique({ where: { id: 'default' } });
  return { state: s, alive: !!s && now.getTime() - s.beatAt.getTime() < HEARTBEAT_STALE_MS };
}

export async function recentJobs(take = 20) {
  return prisma.certJob.findMany({ orderBy: { createdAt: 'desc' }, take });
}
