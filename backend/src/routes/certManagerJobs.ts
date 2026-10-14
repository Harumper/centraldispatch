// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * /api/cert-manager — the jobs (lot CM) and the lifecycle actions of the UI (lot UI-2a). Every write
 * is a job the cert-manager runs (renew, issue the missing ones, sync tls.yml), refused at once
 * when it could not run or a guard of the CLI forbids it (services/certManager/uiActions.ts); the
 * certificate check is the API's own probe sweep, run now. Their state is read back by id.
 * Trim: no « ISSUE » of a free name set from here any more (a footgun for the Let's Encrypt weekly limits):
 * ISSUE_MISSING stays (bounded to the perimeter, idempotent). The ISSUE job itself is untouched — the
 * certificate socle still queues it for its own issuances (consumers, agents) and the cert-manager runs it.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import prisma from '../config/database.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { enqueueCertJob } from '../services/certManager/certJobs.js';
import { ActionRefused, assertDirectoryAllowed, assertEngineReady, recheckCertificates } from '../services/certManager/uiActions.js';

export const jobsRouter = Router();

const JobSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('RENEW'), certificateId: z.string().uuid() }),
  z.object({ kind: z.literal('ISSUE_MISSING'), max: z.number().int().min(1).max(10).optional() }),
  z.object({ kind: z.literal('SYNC_TLS') }),
]);
type JobRequest = z.infer<typeof JobSchema>;

function refused(res: Response, error: unknown, what: string) {
  if (error instanceof ActionRefused) return res.status(error.status).json({ error: error.message, code: error.code });
  console.error(`[CertManagerRoute] ${what}:`, (error as Error).message);
  return res.status(500).json({ error: `Failed: ${what}` });
}

/** The job's payload once every guard passed (throws ActionRefused). */
async function guardedPayload(body: JobRequest): Promise<Record<string, unknown> | null> {
  const { kind, ...rest } = body;
  if (kind === 'RENEW') {
    if (!(await prisma.issuedCertificate.findUnique({ where: { id: body.certificateId }, select: { id: true } }))) return null;
    await assertEngineReady();
    return rest;
  }
  if (kind === 'ISSUE_MISSING') {
    await assertEngineReady();
    await assertDirectoryAllowed(); // lot C1, as certsMaster issue-missing
    return rest;
  }
  await assertEngineReady(false); // SYNC_TLS runs with the issuer off too
  return rest;
}

jobsRouter.get('/jobs/:id', requirePermission('settings:read'), async (req, res) => {
  const job = await prisma.certJob.findUnique({ where: { id: String(req.params.id) } }).catch(() => null);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

jobsRouter.post('/jobs', requirePermission('settings:write'), validateBody(JobSchema), async (req, res) => {
  const body = req.body as JobRequest;
  try {
    const payload = await guardedPayload(body);
    if (!payload) return res.status(404).json({ error: 'Certificate not found' });
    const job = await enqueueCertJob(body.kind, payload, req.session?.user?.id ?? 'ui');
    res.status(202).json(job);
  } catch (error) {
    return refused(res, error, `${body.kind} not queued`);
  }
});

/** Lot UI-2a — re-check the certificates now (the probe sweep of every Let's Encrypt domain, as scheduled). */
jobsRouter.post('/check', requirePermission('settings:write'), async (_req, res) => {
  try {
    const run = await recheckCertificates();
    const statuses: Record<string, number> = {};
    for (const st of Object.values(run.statuses)) statuses[st] = (statuses[st] ?? 0) + 1; // OK / EXPIRING / DEFAULT_CERT / STAGING / ERROR → count
    res.json({ checked: run.checked, statuses, notified: run.notified.length });
  } catch (error) {
    return refused(res, error, 'certificate check');
  }
});
