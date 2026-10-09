// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** /api/delegation/users/:userId/grants — admin only (users:*). A CLIENT or scoped account never reaches it (gate). */
import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import grants, { GrantError } from './grantService.js';

const router = Router();
const SetGrantsSchema = z.object({ traefikIds: z.array(z.string().uuid()).max(100) }).strict();
const STATUS: Record<GrantError['code'], number> = { USER_NOT_FOUND: 404, NOT_SCOPABLE: 409, INSTANCE_NOT_FOUND: 404, CANNOT_GRANT_MASTER: 400 };
const MESSAGE: Partial<Record<GrantError['code'], string>> = {
  CANNOT_GRANT_MASTER: 'A Master carries every client\'s traffic and can never be granted to a client',
  NOT_SCOPABLE: 'An administrator has full access and cannot be given a perimeter',
};

function fail(res: Response, error: unknown, what: string) {
  if (error instanceof GrantError) {
    const ids = error.ids ? { [error.code === 'CANNOT_GRANT_MASTER' ? 'masters' : 'missing']: error.ids } : {};
    return res.status(STATUS[error.code]).json({ error: MESSAGE[error.code] ?? error.code, code: error.code, ...ids });
  }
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
