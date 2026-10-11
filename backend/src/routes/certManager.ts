// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * /api/cert-manager — lot CM. The API reads (the cert-manager's state and health, the certificates —
 * names and dates, never a key — the recent jobs) and asks (a job row the cert-manager runs). It never
 * issues anything itself.
 */
import { Router } from 'express';
import { z } from 'zod';
import prisma from '../config/database.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { certManagerState, enqueueCertJob, recentJobs } from '../services/certManager/certJobs.js';
import { recreateCertManager } from '../services/certManager/certManagerContainer.js';

const router = Router();

const JobSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('RENEW'), certificateId: z.string().uuid() }),
  z.object({ kind: z.literal('ISSUE_MISSING'), max: z.number().int().min(1).max(10).optional() }),
  z.object({ kind: z.literal('SYNC_TLS') }),
]);

router.get('/', requirePermission('settings:read'), async (_req, res) => {
  try {
    const { state, alive } = await certManagerState();
    const certificates = await prisma.issuedCertificate.findMany({
      select: { id: true, names: true, directory: true, challenge: true, custody: true, consumerId: true, notAfter: true, renewFailures: true, lastError: true, nextAttemptAt: true, updatedAt: true },
      orderBy: { notAfter: 'asc' },
    });
    res.json({ alive, state, certificates, jobs: await recentJobs() });
  } catch (error) {
    console.error('[CertManagerRoute] status failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read the cert-manager state' });
  }
});

router.get('/jobs/:id', requirePermission('settings:read'), async (req, res) => {
  const job = await prisma.certJob.findUnique({ where: { id: String(req.params.id) } }).catch(() => null);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

router.post('/jobs', requirePermission('settings:write'), validateBody(JobSchema), async (req, res) => {
  try {
    const { kind, ...payload } = req.body as z.infer<typeof JobSchema>;
    if (kind === 'RENEW' && !(await prisma.issuedCertificate.findUnique({ where: { id: (payload as { certificateId: string }).certificateId }, select: { id: true } }))) {
      return res.status(404).json({ error: 'Certificate not found' });
    }
    const job = await enqueueCertJob(kind, payload, req.session?.user?.id ?? 'ui');
    res.status(202).json(job);
  } catch (error) {
    console.error('[CertManagerRoute] job not queued:', (error as Error).message);
    res.status(500).json({ error: 'Failed to queue the job' });
  }
});

/** The explicit answer to a reported drift: the new container starts before the old one goes. */
router.post('/recreate', requirePermission('settings:write'), async (_req, res) => {
  try {
    await recreateCertManager();
    res.json({ recreated: true });
  } catch (error) {
    console.error('[CertManagerRoute] recreate failed:', (error as Error).message);
    res.status(500).json({ error: `Recreate failed: ${(error as Error).message}` });
  }
});

export default router;
