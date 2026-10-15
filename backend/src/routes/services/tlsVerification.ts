// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — PUT /services/:id/tls-verification { serverName, anchorId, confirm? }: the real strict
 * bridging of a service (all its https junctions), probe-checked before it is written (services/backendProbe/
 * strictVerify.ts). Both null = back to the public roots with the host as name.
 */
import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { scopedService } from '../../middleware/scopeGuards.js';
import { logAudit, AuditAction } from '../../utils/audit.js';
import { applyStrictVerification } from '../../services/backendProbe/strictVerify.js';
import { probeServiceJunctions } from '../../services/backendProbe/junctionProbe.js';
import { autoApplyForService } from './crud.js';

const router = Router();
const StrictVerificationSchema = z.object({
  serverName: z.string().max(253).nullable(),
  anchorId: z.string().uuid().nullable(),
  confirm: z.boolean().optional(),
}).strict();

router.put('/:id/tls-verification', scopedService, requirePermission('services:write'), validateBody(StrictVerificationSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const r = await applyStrictVerification(id, req.body as z.infer<typeof StrictVerificationSchema>);
    if (!r.ok) return res.status(r.status).json(r.body);
    const { serverName, anchorId, confirm } = req.body as z.infer<typeof StrictVerificationSchema>;
    await logAudit({ action: AuditAction.UPDATE, category: 'SERVICE', resourceType: 'Service', resourceId: id, message: `TLS verification: serverName=${serverName ?? '—'}, anchor=${anchorId ?? '—'}${confirm ? ' (confirmed despite a failing probe)' : ''}`, userId: req.session?.user?.id });
    autoApplyForService(id).catch((err) => console.error('[TLS Verification] Auto-apply failed:', err));
    probeServiceJunctions(id, { force: true }).catch((err: Error) => console.error('[TLS Verification] re-probe failed:', err.message)); // measure what is now verified
    res.json({ applied: r.applied, unchecked: r.unchecked });
  } catch (error) {
    console.error('Error setting TLS verification:', error);
    res.status(500).json({ error: 'Failed to set the TLS verification' });
  }
});

export default router;
