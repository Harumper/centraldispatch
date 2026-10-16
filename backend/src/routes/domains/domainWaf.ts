// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 4 — a domain's WAF: GET / PUT /domains/:id/waf { wafEnabled, wafMode, wafLevel, wafExclusions }.
 * The Dispatcher's WAF container follows (services/waf/domainWaf.ts): deployed for the first WAF domain, its rules
 * hot-reloaded at each change (brique 4-ter: no recreation), removed after the last one.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { scopedDomain } from '../../middleware/scopeGuards.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { UpdateDomainWafSchema } from '../../schemas/traefikEntryPoint.js';
import { setDomainWaf, type DomainWafInput } from '../../services/waf/domainWaf.js';

const router = Router();

router.get('/:id/waf', scopedDomain, async (req, res) => {
  try {
    const d = await prisma.domain.findUnique({
      where: { id: req.params.id },
      select: { wafEnabled: true, wafMode: true, wafLevel: true, wafExclusions: true, traefik: { select: { id: true, name: true, role: true, parentId: true, wafEnabled: true, wafContainerName: true } } },
    });
    if (!d) return res.status(404).json({ error: 'Domain not found' });
    res.json(d);
  } catch (error) {
    console.error('Error reading domain WAF:', error);
    res.status(500).json({ error: 'Failed to read the domain WAF' });
  }
});

router.put('/:id/waf', scopedDomain, requirePermission('domains:write'), validateBody(UpdateDomainWafSchema), async (req, res) => {
  try {
    const input = req.body as DomainWafInput;
    const r = await setDomainWaf(req.params.id, input);
    if (!r.ok) return res.status(r.status).json(r.body);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.DOMAIN, resourceType: 'Domain', resourceId: req.params.id, message: `Domain WAF: ${JSON.stringify({ ...input, wafExclusions: input.wafExclusions ? `${input.wafExclusions.length} exclusion(s)` : undefined })}`, userId: req.session?.user?.id });
    // Brique 4-ter: a hot reload refused (the candidate fails nginx -t) or failed — the change was reverted, the previous rules serve.
    if (r.reconcile?.code) {
      return res.status(r.reconcile.code === 'WAF_CONFIG_INVALID' ? 409 : 500).json({ error: r.reconcile.error, code: r.reconcile.code, reconcile: r.reconcile });
    }
    if (r.reconcile?.error || r.reconcile?.masterRoutingApplied === false) {
      return res.status(502).json({ error: r.reconcile.error ?? 'WAF deployed but the Master routing was not applied — traffic still bypasses it', code: 'WAF_NOT_APPLIED', reconcile: r.reconcile });
    }
    res.json({ ok: true, reconcile: r.reconcile });
  } catch (error) {
    console.error('Error setting domain WAF:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to set the domain WAF' });
  }
});

export default router;
