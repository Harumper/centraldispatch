// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager runs the jobs the API writes, oldest first, one at a time (the C1
 * issuance lock still serializes them against the scheduled runs). SYNC_TLS runs even when the
 * issuer is off (the Masters' files follow the database and the mode in effect: a rollback must
 * complete); issuing jobs need the issuer on. A job left RUNNING by a crash is failed at start.
 */
import type { CertJob, Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { issuerEnabled } from '../certSocle/certDirectory.js';
import { issueAndStore } from '../certSocle/certIssuance.js';
import { issueMissing } from '../certSocle/certPlanner.js';
import { stagingWhereProductionExpected } from '../certSocle/directoryGuard.js';
import { syncAllMasterTls } from '../certSocle/master/masterTls.js';
import type { Challenge, Custody } from '../certSocle/certStore.js';
import { notifyCertificateRenewed } from '../notification/eventNotifiers.js';

type Payload = Record<string, unknown>;

async function renewNow(p: Payload) {
  const row = await prisma.issuedCertificate.findUniqueOrThrow({ where: { id: String(p.certificateId) } });
  const r = await issueAndStore({ names: row.names, challenge: row.challenge as Challenge, custody: row.custody as Custody, consumerId: row.consumerId }, { directory: row.directory });
  await notifyCertificateRenewed(row.nameKey).catch((e) => console.error('[CertManager] renewal notification failed:', (e as Error).message));
  return r;
}

async function issueMissingNow(p: Payload) {
  const refused = p.allowStaging ? null : await stagingWhereProductionExpected(); // lot C1
  if (refused) throw new Error(refused);
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  const r = await issueMissing({ max: Number(p.max ?? 3), filesMode: p.filesMode === undefined ? s?.masterTlsSource === 'CD_FILES' : Boolean(p.filesMode) });
  if (r.errors.length && !r.issued.length) throw new Error(r.errors.join(' | ')); // nothing issued: the job failed (a partial run stays DONE, its errors in the result)
  return r;
}

/** What a job does; throws on failure (its message is the job's error). */
export async function executeJob(job: Pick<CertJob, 'kind' | 'payload'>): Promise<unknown> {
  const p = (job.payload ?? {}) as Payload;
  if (job.kind === 'SYNC_TLS') return { masters: await syncAllMasterTls() };
  if (!issuerEnabled()) throw new Error('the issuer is off (EXP02_WILDCARD_ISSUER is not 1): the cert-manager is inert');
  if (job.kind === 'ISSUE') {
    const refused = p.consumerId || p.allowStaging ? null : await stagingWhereProductionExpected(); // lot UI-2a: CD's own issuance, guarded as issue-missing
    if (refused) throw new Error(refused);
    return issueAndStore({ names: p.names as string[], challenge: p.challenge as Challenge, custody: p.custody as Custody, consumerId: (p.consumerId as string | null) ?? null });
  }
  if (job.kind === 'RENEW') return renewNow(p);
  if (job.kind === 'ISSUE_MISSING') return issueMissingNow(p);
  throw new Error(`unknown job kind ${String(job.kind)}`);
}

/** Claim the oldest pending job (PENDING → RUNNING, conditionally), or null. */
export async function claimNext(): Promise<CertJob | null> {
  const next = await prisma.certJob.findFirst({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' } });
  if (!next) return null;
  const { count } = await prisma.certJob.updateMany({ where: { id: next.id, status: 'PENDING' }, data: { status: 'RUNNING', startedAt: new Date() } });
  return count ? next : null;
}

export async function runOne(job: CertJob): Promise<void> {
  console.log(`[CertManager] job ${job.kind} ${job.id} started (requested by ${job.requestedBy ?? '?'})`);
  try {
    const result = await executeJob(job);
    await prisma.certJob.update({ where: { id: job.id }, data: { status: 'DONE', result: JSON.parse(JSON.stringify(result ?? null)) as Prisma.InputJsonValue, finishedAt: new Date() } });
    console.log(`[CertManager] job ${job.kind} ${job.id} done`);
  } catch (error) {
    const message = (error as Error).message.slice(0, 500);
    await prisma.certJob.update({ where: { id: job.id }, data: { status: 'FAILED', error: message, finishedAt: new Date() } });
    console.error(`[CertManager] job ${job.kind} ${job.id} FAILED: ${message}`);
  }
}

/** Run every pending job, in order. */
export async function drainJobs(): Promise<number> {
  let n = 0;
  for (let job = await claimNext(); job; job = await claimNext()) { await runOne(job); n++; }
  return n;
}

/** Start-up: a job left RUNNING was interrupted by a restart — failed, never silently lost. */
export async function failInterrupted(): Promise<number> {
  const { count } = await prisma.certJob.updateMany({ where: { status: 'RUNNING' }, data: { status: 'FAILED', error: 'interrupted: the cert-manager restarted — request it again', finishedAt: new Date() } });
  return count;
}
