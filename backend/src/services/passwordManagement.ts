// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Password lifecycle for LOCAL accounts (User.passwordHash):
 *  - self-change (current password verified, strength rules, other sessions revoked);
 *  - admin reset (temporary or chosen password, forces a change at next login, every
 *    session of the target revoked);
 *  - admin unlock (clears the lockout counters).
 * The hash never leaves this module except into the database.
 */

import crypto from 'crypto';
import prisma from '../config/database.js';
import { hashPassword, verifyPassword, passwordRejection } from '../utils/password.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { isLocked, registerFailedAttempt } from './localAuth.js';
import { isLocalAuthEnabled } from '../config/secrets.js';

export type PasswordFailure = 'NOT_FOUND' | 'NOT_LOCAL_ACCOUNT' | 'INVALID_CURRENT_PASSWORD' | 'WEAK_PASSWORD' | 'SELF_RESET' | 'ACCOUNT_LOCKED' | 'LOCAL_AUTH_DISABLED';
export type PasswordResult<T = unknown> = ({ ok: true } & T) | { ok: false; code: PasswordFailure; message?: string; lockedUntil?: Date };

export interface Actor { id: string; email: string; ip?: string }

/** A purely local account must not look for Keycloak roles it will never have. */
export const LOCAL_ACCOUNT_DEFAULTS = { useKeycloakRole: false } as const;

/** 20 chars from a URL-safe alphabet (~119 bits), easy to copy, no ambiguous look-alikes removed on purpose: it is shown once. */
export function generateTemporaryPassword(): string {
  return crypto.randomBytes(15).toString('base64url');
}

/**
 * Drop the express-session rows of a user (UserSession = connect-pg-simple table),
 * optionally keeping the caller's own. Best effort: a store hiccup must not fail the
 * password operation itself (the new hash is already written).
 */
export async function revokeUserSessions(userId: string, keepSid?: string): Promise<void> {
  try {
    await prisma.userSession.deleteMany({
      where: { sess: { path: ['user', 'dbUserId'], equals: userId }, ...(keepSid ? { sid: { not: keepSid } } : {}) },
    });
  } catch (error) {
    console.error('[Password] Session revocation failed:', (error as Error).message);
  }
}

export async function changeOwnPassword(actor: Actor, currentPassword: string, newPassword: string, keepSid?: string): Promise<PasswordResult> {
  const user = await prisma.user.findUnique({ where: { id: actor.id } });
  if (!user) return { ok: false, code: 'NOT_FOUND' };
  if (!user.passwordHash) return { ok: false, code: 'NOT_LOCAL_ACCOUNT' };
  if (isLocked(user)) return { ok: false, code: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil! };
  if (!verifyPassword(currentPassword, user.passwordHash)) {
    // Same counter as the login: a stolen session must not be a free password-guessing oracle.
    const r = await registerFailedAttempt(user, actor.ip, 'Password change refused: wrong current password');
    if (r.locked) {
      await revokeUserSessions(user.id); // every session, the guessing one included
      return { ok: false, code: 'ACCOUNT_LOCKED', lockedUntil: r.lockedUntil! };
    }
    return { ok: false, code: 'INVALID_CURRENT_PASSWORD' };
  }
  const rejection = passwordRejection(newPassword);
  if (rejection) return { ok: false, code: 'WEAK_PASSWORD', message: rejection };
  if (newPassword === currentPassword) return { ok: false, code: 'WEAK_PASSWORD', message: 'New password must differ from the current one' };

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: hashPassword(newPassword), passwordChangedAt: new Date(), mustChangePassword: false, failedLoginCount: 0, lockedUntil: null },
  });
  await revokeUserSessions(user.id, keepSid);
  await logAudit({ action: AuditAction.PASSWORD_CHANGE, category: AuditCategory.AUTH, resourceType: 'Password', resourceId: user.id, resourceName: user.email,
    userId: user.id, userEmail: user.email, userIp: actor.ip ?? null, message: 'Password changed by the user' });
  return { ok: true };
}

export async function adminResetPassword(targetId: string, admin: Actor, chosen?: string): Promise<PasswordResult<{ temporaryPassword?: string }>> {
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) return { ok: false, code: 'NOT_FOUND' };
  if (target.id === admin.id) return { ok: false, code: 'SELF_RESET', message: 'Change your own password from the account tab' };
  // A password only makes sense while password sign-in is enabled.
  if (!isLocalAuthEnabled()) return { ok: false, code: 'LOCAL_AUTH_DISABLED', message: 'Password sign-in is disabled on this server' };
  // No password yet: only an SSO account can get an INITIAL one (it becomes linked: SSO + local).
  const initial = !target.passwordHash;
  if (initial && !target.keycloakId) return { ok: false, code: 'NOT_LOCAL_ACCOUNT', message: 'This account has no sign-in method to extend' };
  if (chosen !== undefined) {
    const rejection = passwordRejection(chosen);
    if (rejection) return { ok: false, code: 'WEAK_PASSWORD', message: rejection };
  }
  const temporaryPassword = chosen === undefined ? generateTemporaryPassword() : undefined;
  await prisma.user.update({
    where: { id: target.id },
    data: {
      passwordHash: hashPassword(chosen ?? temporaryPassword!), passwordChangedAt: new Date(), mustChangePassword: true,
      failedLoginCount: 0, lockedUntil: null,
      ...(target.keycloakId ? {} : LOCAL_ACCOUNT_DEFAULTS),
    },
  });
  // A reset rotates a credential the user had: sign every session out. An INITIAL password only adds a
  // way in to an SSO account, its Keycloak sessions stay valid (useKeycloakRole untouched too).
  if (!initial) await revokeUserSessions(target.id);
  await logAudit({ action: AuditAction.PASSWORD_RESET, category: AuditCategory.AUTH, resourceType: 'Password', resourceId: target.id, resourceName: target.email,
    userId: admin.id, userEmail: admin.email, userIp: admin.ip ?? null,
    message: initial
      ? `Initial local password set by admin ${admin.email} on an SSO account (now linked: SSO + local); must be changed at the first password sign-in`
      : `Password reset by admin ${admin.email} (${temporaryPassword ? 'temporary password issued' : 'password set by admin'}); user must change it at next login` });
  return { ok: true, ...(temporaryPassword ? { temporaryPassword } : {}) };
}

export async function unlockAccount(targetId: string, admin: Actor): Promise<PasswordResult> {
  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) return { ok: false, code: 'NOT_FOUND' };
  const cleared = target.failedLoginCount;
  await prisma.user.update({ where: { id: target.id }, data: { failedLoginCount: 0, lockedUntil: null } });
  await logAudit({ action: AuditAction.ACCOUNT_UNLOCK, category: AuditCategory.AUTH, resourceType: 'User', resourceId: target.id, resourceName: target.email,
    userId: admin.id, userEmail: admin.email, userIp: admin.ip ?? null,
    message: `Account unlocked by admin ${admin.email} (${cleared} failed attempts cleared)` });
  return { ok: true };
}
