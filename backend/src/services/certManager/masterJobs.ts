// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — the Master switch (enable / disable) and the acme.json import asked from the UI: jobs like
 * the others (their state read back by id), but run by the API — it holds the Docker socket the
 * recreate needs, the cert-manager does not. One at a time; the guards are re-checked when the job
 * runs (masterSwitch.ts, the CLI's own code); a job interrupted by an API restart is failed at boot.
 */
import type { CertJob, CertJobKind } from '@prisma/client';
import prisma from '../../config/database.js';
import { enableRefusal, disableRefusal, enableMaster, disableMaster } from '../certSocle/master/masterSwitch.js';
import { importAcmeFiles, masterAcmeFiles } from '../certSocle/master/acmeImport.js';
import { enqueueCertJob } from './certJobs.js';
import { API_JOB_KINDS, claimNext, runOne } from './jobRunner.js';
import { ActionRefused } from './uiActions.js';

type ApiJobKind = 'MASTER_ENABLE' | 'MASTER_DISABLE' | 'ACME_IMPORT';

/** An import's outcome: counts and names, never a key. */
export async function importSummary(apply: boolean) {
  const r = await importAcmeFiles(await masterAcmeFiles(), { apply });
  return { applied: r.applied, files: r.files, imported: r.imported, skipped: r.skipped, inRenewalWindow: r.inRenewalWindow, directoryMismatch: r.directoryMismatch ?? null };
}

async function execute(job: CertJob): Promise<unknown> {
  const steps: string[] = [];
  const emit = (line: string) => { steps.push(line); console.log(`[MasterSwitch] ${line}`); };
  const by = job.requestedBy ?? 'ui';
  if (job.kind === 'MASTER_ENABLE') {
    const r = await enableRefusal({ refuseIfAlready: true });
    if (r) throw new Error(r.refused);
    const { recreated } = await enableMaster({ recreate: true, emit, requestedBy: by }); // lot B: a Master without a container throws — the job FAILS with why
    return { steps, recreated };
  }
  if (job.kind === 'MASTER_DISABLE') {
    const r = await disableRefusal({ refuseIfAlready: true });
    if (r) throw new Error(r.refused);
    await disableMaster({ emit, requestedBy: by });
    return { steps };
  }
  if (job.kind === 'ACME_IMPORT') return importSummary(true); // no ACME call: certificates read from acme*.json, stored as they are
  throw new Error(`not an API job: ${job.kind}`);
}

/** Queue it (refused while another switch / import is pending or running) and run it now, in the background. */
export async function requestApiJob(kind: ApiJobKind, requestedBy: string): Promise<CertJob> {
  const busy = await prisma.certJob.findFirst({ where: { kind: { in: API_JOB_KINDS }, status: { in: ['PENDING', 'RUNNING'] } }, select: { kind: true } });
  if (busy) throw new ActionRefused('SWITCH_RUNNING', `a ${busy.kind} job is already pending or running`);
  const job = await enqueueCertJob(kind as CertJobKind, {}, requestedBy);
  void (async () => {
    const claimed = await claimNext(API_JOB_KINDS);
    if (claimed) await runOne(claimed, execute);
  })().catch((e) => console.error('[MasterSwitch] job not run:', (e as Error).message));
  return job;
}

/** API boot: a switch / import left pending or running by the last stop is failed — never silently resumed. */
export async function failInterruptedApiJobs(): Promise<number> {
  const { count } = await prisma.certJob.updateMany({
    where: { kind: { in: API_JOB_KINDS }, status: { in: ['PENDING', 'RUNNING'] } },
    data: { status: 'FAILED', error: 'interrupted: the API restarted — check the Master, then request it again', finishedAt: new Date() },
  });
  if (count) console.warn(`[MasterSwitch] ${count} job(s) interrupted by the last API stop marked FAILED`);
  return count;
}
