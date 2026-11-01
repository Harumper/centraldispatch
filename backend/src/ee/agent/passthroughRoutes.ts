// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot passthrough (option B), P2 — under /api/agent; lot T6b: an admin, a global operator, or a scoped operator whose
 * host's domain is on its instances and whose attached agent it may manage (agentGuards.ts; 403 AGENT_FORBIDDEN otherwise):
 *   GET /routes/:routeId/passthrough            { tlsPassthrough, blockers } — what the matrix says, nothing written
 *   PUT /routes/:routeId/passthrough { enabled } set (409 PASSTHROUGH_BLOCKED, the blockers by name) or clear
 * The core route API refuses the field (its schema is strict): this is the only way to set it.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { agentByRoute } from './agentGuards.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { passthroughBlockers } from '../../services/traefik/passthroughGuard.js';
import { passthroughContext, setPassthrough, PassthroughError } from './passthroughService.js';

const router = Router();
const Body = z.object({ enabled: z.boolean() }).strict();
const validId = (id: string) => z.guid().safeParse(id).success;

function fail(res: Response, e: unknown) {
  if (e instanceof PassthroughError) {
    return e.code === 'NOT_FOUND' ? res.status(404).json({ error: e.message }) : res.status(409).json({ error: e.message, code: 'PASSTHROUGH_BLOCKED', blockers: e.blockers });
  }
  console.error('[Agent] passthrough failed:', (e as Error).message);
  return res.status(500).json({ error: 'Setting the passthrough failed' });
}

router.get('/routes/:routeId/passthrough', agentByRoute, requirePermission('certificates:read'), async (req, res) => {
  try {
    const ctx = validId(req.params.routeId) ? await passthroughContext(req.params.routeId) : null;
    if (!ctx) return res.status(404).json({ error: 'route not found' });
    const row = await prisma.route.findUnique({ where: { id: ctx.route.id }, select: { tlsPassthrough: true } });
    res.json({ tlsPassthrough: row?.tlsPassthrough ?? false, blockers: passthroughBlockers(ctx) });
  } catch (e) { fail(res, e); }
});

router.put('/routes/:routeId/passthrough', agentByRoute, requirePermission('certificates:write'), validateBody(Body), async (req, res) => {
  try {
    if (!validId(req.params.routeId)) return res.status(404).json({ error: 'route not found' });
    const out = await setPassthrough(req.params.routeId, (req.body as z.infer<typeof Body>).enabled);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.ROUTE, resourceType: 'Route', resourceId: out.id, resourceName: `tlsPassthrough=${out.tlsPassthrough}`, userId: req.session?.user?.id }).catch(() => {});
    res.json(out);
  } catch (e) { fail(res, e); }
});

export default router;
