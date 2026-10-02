// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Password management routes (mounted under /api/users, behind the auth gate):
 *   POST /me/password            — the signed-in LOCAL user changes their own password
 *   POST /:id/reset-password     — admin resets a local user's password (users:write)
 *   POST /:id/unlock             — admin clears a lockout (users:write)
 * Responses never carry a hash; a generated temporary password is returned exactly once.
 */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { ChangePasswordSchema, ResetPasswordSchema } from '../../schemas/user.js';
import { changeOwnPassword, adminResetPassword, unlockAccount, type PasswordFailure } from '../../services/passwordManagement.js';

const router = Router();

const STATUS: Record<PasswordFailure, number> = {
  NOT_FOUND: 404, NOT_LOCAL_ACCOUNT: 409, INVALID_CURRENT_PASSWORD: 401, WEAK_PASSWORD: 400, SELF_RESET: 400,
};
const DEFAULT_MESSAGE: Record<PasswordFailure, string> = {
  NOT_FOUND: 'User not found', NOT_LOCAL_ACCOUNT: 'This account has no local password',
  INVALID_CURRENT_PASSWORD: 'Current password is incorrect', WEAK_PASSWORD: 'Password rejected', SELF_RESET: 'Use the account tab to change your own password',
};
function refuse(res: import('express').Response, code: PasswordFailure, message?: string) {
  return res.status(STATUS[code]).json({ error: message ?? DEFAULT_MESSAGE[code], code });
}

router.post('/me/password', validateBody(ChangePasswordSchema), async (req, res) => {
  const me = req.session?.user;
  if (!me?.dbUserId) return res.status(400).json({ error: 'No local account for this session', code: 'NOT_LOCAL_ACCOUNT' });
  try {
    const { currentPassword, newPassword } = req.body as { currentPassword: string; newPassword: string };
    const result = await changeOwnPassword({ id: me.dbUserId, email: me.email, ip: req.ip }, currentPassword, newPassword, req.sessionID);
    if (!result.ok) return refuse(res, result.code, result.message);
    res.json({ success: true });
  } catch (error) {
    console.error('[Password] change failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

router.post('/:id/reset-password', requirePermission('users:write'), validateBody(ResetPasswordSchema), async (req, res) => {
  const me = req.session!.user!;
  try {
    const { password } = req.body as { password?: string };
    const result = await adminResetPassword(String(req.params.id), { id: me.dbUserId ?? me.id, email: me.email, ip: req.ip }, password);
    if (!result.ok) return refuse(res, result.code, result.message);
    res.json({ success: true, ...(result.temporaryPassword ? { temporaryPassword: result.temporaryPassword } : {}) });
  } catch (error) {
    console.error('[Password] reset failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

router.post('/:id/unlock', requirePermission('users:write'), async (req, res) => {
  const me = req.session!.user!;
  try {
    const result = await unlockAccount(String(req.params.id), { id: me.dbUserId ?? me.id, email: me.email, ip: req.ip });
    if (!result.ok) return refuse(res, result.code, result.message);
    res.json({ success: true });
  } catch (error) {
    console.error('[Password] unlock failed:', (error as Error).message);
    res.status(500).json({ error: 'Failed to unlock account' });
  }
});

export default router;
