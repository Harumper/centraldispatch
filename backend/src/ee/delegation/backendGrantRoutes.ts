// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c — /api/delegation/…/backend-grants, admin only (users:*): a CLIENT or a scoped account never reaches it (gate).
 *  - GET / PUT /users/:userId/backend-grants — an operator's granted backends (mode, port range) and its creation flag;
 *  - POST /instances/:traefikId/backend-grants — one backend granted to every operator of that container;
 *  - GET /users/:userId/suggested-backend-grants — what its perimeter uses but is not granted: PROPOSED, never written.
 */
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import service, { BackendGrantError } from './backendGrantService.js';

const router = Router();
const Port = z.number().int().min(1).max(65535);
/** PORT_SCOPED: a range, mandatory; FULL: a range or none; LOCKED: none — always start ≤ end. */
const Grant = z.object({
  backendId: z.guid(), mode: z.enum(['FULL', 'PORT_SCOPED', 'LOCKED']), portStart: Port.nullable().optional(), portEnd: Port.nullable().optional(),
}).strict().superRefine((g, ctx) => {
  const both = g.portStart != null && g.portEnd != null; const none = g.portStart == null && g.portEnd == null;
  if (!both && !none) ctx.addIssue({ code: 'custom', path: ['portEnd'], message: 'a port range needs both its start and its end' });
  if (g.mode === 'PORT_SCOPED' && !both) ctx.addIssue({ code: 'custom', path: ['portStart'], message: 'a port-scoped grant needs its port range' });
  if (g.mode === 'LOCKED' && !none) ctx.addIssue({ code: 'custom', path: ['portStart'], message: 'a locked grant has no port range' });
  if (both && g.portStart! > g.portEnd!) ctx.addIssue({ code: 'custom', path: ['portEnd'], message: 'the range ends before it starts' });
});
const SetSchema = z.object({ canCreateBackends: z.boolean(), grants: z.array(Grant).max(500) }).strict();
const STATUS: Record<BackendGrantError['code'], number> = { USER_NOT_FOUND: 404, NOT_SCOPABLE: 409, BACKEND_NOT_FOUND: 404, INSTANCE_NOT_FOUND: 404 };

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof BackendGrantError) {
    return res.status(STATUS[error.code]).json({ error: error.code === 'NOT_SCOPABLE' ? 'Backend grants are for a viewer or an operator account' : error.code, code: error.code, ...(error.ids ? { missing: error.ids } : {}) });
  }
  console.error(`[Delegation] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

router.get('/users/:userId/backend-grants', requirePermission('users:read'), async (req, res) => {
  try { res.json(await service.list(req.params.userId)); } catch (e) { fail(res, e, 'Reading the backend grants'); }
});

router.get('/users/:userId/suggested-backend-grants', requirePermission('users:read'), async (req, res) => {
  try { res.json(await service.suggestions(req.params.userId)); } catch (e) { fail(res, e, 'Computing the suggested backend grants'); }
});

router.put('/users/:userId/backend-grants', requirePermission('users:write'), validateBody(SetSchema), async (req, res) => {
  try {
    const result = await service.set(req.params.userId, req.body as z.infer<typeof SetSchema>, req.session?.user?.dbUserId ?? null);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.AUTH, resourceType: 'BackendAccessGrant', resourceId: req.params.userId,
      resourceName: req.params.userId, newState: result, userId: req.session?.user?.id });
    res.json(result);
  } catch (e) { fail(res, e, 'Setting the backend grants'); }
});

router.post('/instances/:traefikId/backend-grants', requirePermission('users:write'), validateBody(Grant), async (req, res) => {
  try {
    const result = await service.grantToDelegates(req.params.traefikId, req.body as z.infer<typeof Grant>, req.session?.user?.dbUserId ?? null);
    await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.AUTH, resourceType: 'BackendAccessGrant', resourceId: req.params.traefikId,
      resourceName: req.params.traefikId, newState: { ...req.body, ...result }, userId: req.session?.user?.id });
    res.json(result);
  } catch (e) { fail(res, e, 'Granting the backend to the delegates'); }
});

export default router;
