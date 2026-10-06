// SPDX-License-Identifier: AGPL-3.0-or-later
/** /api/delegation/users/:userId/grants — admin only (users:*). A CLIENT never reaches it (gate). */
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import grants, { GrantError } from './grantService.js';

const router = Router();
const SetGrantsSchema = z.object({ traefikIds: z.array(z.string().uuid()).max(100) }).strict();
const STATUS: Record<GrantError['code'], number> = { USER_NOT_FOUND: 404, NOT_CLIENT: 409, INSTANCE_NOT_FOUND: 404 };

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof GrantError) return res.status(STATUS[error.code]).json({ error: error.code, code: error.code, ...(error.missing ? { missing: error.missing } : {}) });
  console.error(`[Delegation] ${what} failed:`, (error as Error).message);
  return res.status(500).json({ error: `${what} failed` });
}

router.get('/users/:userId/grants', requirePermission('users:read'), async (req, res) => {
  try { res.json(await grants.list(req.params.userId)); } catch (e) { fail(res, e, 'Reading the grants'); }
});

router.put('/users/:userId/grants', requirePermission('users:write'), validateBody(SetGrantsSchema), async (req, res) => {
  try {
    const result = await grants.set(req.params.userId, (req.body as { traefikIds: string[] }).traefikIds);
    if (result.changed) {
      await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.AUTH, resourceType: 'UserInstanceGrant', resourceId: req.params.userId,
        resourceName: req.params.userId, newState: { traefikIds: result.grants.map((g) => g.traefikId) }, userId: req.session?.user?.id });
    }
    res.json(result);
  } catch (e) { fail(res, e, 'Setting the grants'); }
});

export default router;
