// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 3 — trust anchors (private CA / pinned certificate) that backends are verified against. */
import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { logAudit, AuditAction } from '../utils/audit.js';
import { listAnchors, createAnchor, deleteAnchor } from '../services/trustAnchors/trustAnchorService.js';

const router = Router();
const CreateAnchorSchema = z.object({
  name: z.string().trim().min(1).max(100),
  kind: z.enum(['CA', 'PIN']),
  pem: z.string().min(1).max(20_000),
}).strict();

router.get('/', async (_req, res) => {
  try {
    res.json(await listAnchors());
  } catch (error) {
    console.error('[TrustAnchors] list failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to list trust anchors' });
  }
});

router.post('/', requirePermission('services:write'), validateBody(CreateAnchorSchema), async (req, res) => {
  try {
    const r = await createAnchor(req.body as z.infer<typeof CreateAnchorSchema>);
    if (!r.ok) return res.status(400).json({ error: r.error });
    if (!r.existed) await logAudit({ action: AuditAction.CREATE, category: 'SERVICE', resourceType: 'TrustAnchor', resourceId: r.anchor.id, resourceName: r.anchor.name, message: `Trust anchor added (${r.anchor.kind}, ${r.anchor.fingerprint})`, userId: req.session?.user?.id });
    res.status(r.existed ? 200 : 201).json(r.anchor);
  } catch (error) {
    console.error('[TrustAnchors] create failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to create the trust anchor' });
  }
});

router.delete('/:id', requirePermission('services:write'), async (req, res) => {
  try {
    const r = await deleteAnchor(req.params.id);
    if (r === 'missing') return res.status(404).json({ error: 'Trust anchor not found' });
    if (r === 'inUse') return res.status(409).json({ error: 'This trust anchor still verifies backends — clear their verification first', code: 'ANCHOR_IN_USE' });
    await logAudit({ action: AuditAction.DELETE, category: 'SERVICE', resourceType: 'TrustAnchor', resourceId: req.params.id, message: 'Trust anchor deleted', userId: req.session?.user?.id });
    res.json({ success: true });
  } catch (error) {
    console.error('[TrustAnchors] delete failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to delete the trust anchor' });
  }
});

export default router;
