// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The « Backend » termination of a domain (services/passthrough/domainPassthrough.ts) — ADMIN only, like the termination:
 *   GET /:id/passthrough            { enabled, partial, hosts: [{ routeId, host, tlsPassthrough, blockers }] }
 *   PUT /:id/passthrough { enabled } all the domain's HTTP hosts, or none: 409 PASSTHROUGH_BLOCKED (each host's blockers)
 *                                    / NO_HOST; clearing always allowed. 403 ADMIN_ONLY for any other role.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/roleAuth.js';
import { adminOnly } from '../../middleware/adminOnly.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { domainPassthrough, setDomainPassthrough, DomainPassthroughError } from '../../services/passthrough/domainPassthrough.js';

const router = Router();
const Body = z.object({ enabled: z.boolean() }).strict();
const admin = adminOnly('choose where a domain\'s TLS ends');
const validId = (id: string) => z.guid().safeParse(id).success;

function fail(res: Response, e: unknown) {
  if (e instanceof DomainPassthroughError) {
    if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
    return res.status(409).json({ error: e.message, code: e.code === 'BLOCKED' ? 'PASSTHROUGH_BLOCKED' : 'NO_HOST', hosts: e.hosts });
  }
  console.error('[Passthrough] failed:', (e as Error).message);
  return res.status(500).json({ error: 'Setting the backend termination failed' });
}

router.get('/:id/passthrough', requirePermission('domains:read'), admin, async (req, res) => {
  try {
    const state = validId(req.params.id) ? await domainPassthrough(req.params.id) : null;
    if (!state) return res.status(404).json({ error: 'domain not found' });
    res.json({ enabled: state.enabled, partial: state.partial, hosts: state.hosts });
  } catch (e) { fail(res, e); }
});

router.put('/:id/passthrough', requirePermission('domains:write'), admin, validateBody(Body), async (req, res) => {
  try {
    if (!validId(req.params.id)) return res.status(404).json({ error: 'domain not found' });
    const out = await setDomainPassthrough(req.params.id, (req.body as z.infer<typeof Body>).enabled);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.DOMAIN, resourceType: 'Domain', resourceId: req.params.id, resourceName: `backend termination=${out.enabled}`, userId: req.session?.user?.id }).catch(() => {});
    res.json(out);
  } catch (e) { fail(res, e); }
});

export default router;
