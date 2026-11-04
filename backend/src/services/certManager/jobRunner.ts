// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager runs the jobs the API writes, oldest first, one at a time (the C1
 * issuance lock still serializes them against the scheduled runs). SYNC_TLS runs even when the
 * issuer is off (the Masters' files follow the database and the mode in effect: a rollback must
 * complete); issuing jobs need the issuer on. A job left RUNNING by a crash is failed at start.
 * Lot UI-2b: the Master switch and the acme.json import are jobs too, but the API runs them (it holds
 * the Docker socket, the cert-manager does not): the cert-manager never claims nor fails them.
 */
import type { CertJob, CertJobKind, Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { issuerEnabled } from '../certSocle/certDirectory.js';
import { issueAndStore } from '../certSocle/certIssuance.js';
import { issueMissing } from '../certSocle/certPlanner.js';
import { stagingWhereProductionExpected } from '../certSocle/directoryGuard.js';
import { syncAllMasterTls } from '../certSocle/master/masterTls.js';
import type { Challenge, Custody } from '../certSocle/certStore.js';
import { notifyCertificateRenewed } from '../notification/eventNotifiers.js';

type Payload = Record<string, unknown>;

/** What the cert-manager runs; the rest (API_JOB_KINDS) is the API's. */
export const CERT_MANAGER_JOB_KINDS: CertJobKind[] = ['ISSUE', 'RENEW', 'ISSUE_MISSING', 'SYNC_TLS'];
export const API_JOB_KINDS: CertJobKind[] = ['MASTER_ENABLE', 'MASTER_DISABLE', 'ACME_IMPORT'];

async function renewNow(p: Payload) {
  const row = await prisma.issuedCertificate.findUniqueOrThrow({ where: { id: String(p.certificateId) } });
  if (row.consumerId) throw new Error('a consumer\'s certificate is not renewed by CentralDispatch'); // lot E4: CD renews its own rows only
  const r = await issueAndStore({ names: row.names, challenge: row.challenge as Challenge, custody: row.custody as Custody }, { directory: row.directory });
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
    const refused = p.allowStaging ? null : await stagingWhereProductionExpected(); // lot UI-2a: CD's own issuance, guarded as issue-missing
    if (refused) throw new Error(refused);
    return issueAndStore({ names: p.names as string[], challenge: p.challenge as Challenge, custody: p.custody as Custody });
  }
  if (job.kind === 'RENEW') return renewNow(p);
  if (job.kind === 'ISSUE_MISSING') return issueMissingNow(p);
  throw new Error(`unknown job kind ${String(job.kind)}`);
}

/** Claim the oldest pending job (PENDING → RUNNING, conditionally), or null. */
export async function claimNext(kinds: CertJobKind[] = CERT_MANAGER_JOB_KINDS): Promise<CertJob | null> {
  const next = await prisma.certJob.findFirst({ where: { status: 'PENDING', kind: { in: kinds } }, orderBy: { createdAt: 'asc' } });
  if (!next) return null;
  const { count } = await prisma.certJob.updateMany({ where: { id: next.id, status: 'PENDING' }, data: { status: 'RUNNING', startedAt: new Date() } });
  return count ? next : null;
}

export async function runOne(job: CertJob, execute: (job: CertJob) => Promise<unknown> = executeJob): Promise<void> {
  console.log(`[CertManager] job ${job.kind} ${job.id} started (requested by ${job.requestedBy ?? '?'})`);
  try {
    const result = await execute(job);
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
export async function failInterrupted(kinds: CertJobKind[] = CERT_MANAGER_JOB_KINDS, who = 'the cert-manager'): Promise<number> {
  const { count } = await prisma.certJob.updateMany({ where: { status: 'RUNNING', kind: { in: kinds } }, data: { status: 'FAILED', error: `interrupted: ${who} restarted — request it again`, finishedAt: new Date() } });
  return count;
}
