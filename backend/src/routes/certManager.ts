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
import { inventory, type InventoryFilters } from '../services/certManager/inventory.js';
import { certificateDetail, probeFor } from '../services/certManager/inventoryDetail.js';

const router = Router();

const JobSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('RENEW'), certificateId: z.string().uuid() }),
  z.object({ kind: z.literal('ISSUE_MISSING'), max: z.number().int().min(1).max(10).optional() }),
  z.object({ kind: z.literal('SYNC_TLS') }),
]);

router.get('/', requirePermission('settings:read'), async (_req, res) => {
  try {
    const { state, alive } = await certManagerState();
    res.json({ alive, state, certificates: await inventory(), jobs: await recentJobs() }); // lot UI-1: the enriched rows (owner, cran, state)
  } catch (error) {
    console.error('[CertManagerRoute] status failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read the cert-manager state' });
  }
});

// Lot UI-1 — the inventory: filters (state, expiring within N days, cran, owner) and sort; then one certificate.
const Filters = z.object({
  state: z.string().optional().transform((v) => (v ? v.split(',') : undefined)).pipe(z.array(z.enum(['EXPIRED', 'FAILING', 'RENEWING', 'EXPIRING', 'VALID'])).optional()),
  expiringWithinDays: z.coerce.number().int().min(0).max(3650).optional(),
  cran: z.enum(['MASTER', 'DISPATCHER', 'BACKEND', 'HANDOVER']).optional(),
  owner: z.enum(['CD', 'CONSUMER', 'AGENT']).optional(),
  sort: z.enum(['expiry', 'state', 'name']).optional(),
});

router.get('/certificates', requirePermission('settings:read'), async (req, res) => {
  const parsed = Filters.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: `Invalid filter: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}` });
  try { res.json(await inventory(parsed.data as InventoryFilters)); } catch (error) {
    console.error('[CertManagerRoute] inventory failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read the certificates' });
  }
});

router.get('/certificates/:id', requirePermission('settings:read'), async (req, res) => {
  try {
    const detail = await certificateDetail(String(req.params.id));
    return detail ? res.json(detail) : res.status(404).json({ error: 'Certificate not found' });
  } catch (error) {
    console.error('[CertManagerRoute] detail failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read the certificate' });
  }
});

/** On demand only (a live TLS handshake): serial number, issuing CA, SANs, validity of what is served. */
router.get('/certificates/:id/live', requirePermission('settings:read'), async (req, res) => {
  try {
    const live = await probeFor(String(req.params.id));
    return live ? res.json(live) : res.status(404).json({ error: 'Certificate not found' });
  } catch (error) {
    console.error('[CertManagerRoute] live probe failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to probe the certificate' });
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
