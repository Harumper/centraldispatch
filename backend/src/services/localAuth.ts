// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Local (email + password) login with a DB-backed per-account lockout.
 *
 * Security properties:
 *  - unknown email and wrong password answer the SAME code (INVALID_CREDENTIALS) and
 *    both run one scrypt verification, so neither the response nor its timing says
 *    whether the email exists;
 *  - every failure increments User.failedLoginCount and is audited (LOGIN_FAILED);
 *    every LOCKOUT_THRESHOLD consecutive failures lock the account for a doubling
 *    duration (15 min, 30 min, 1 h, … capped at 24 h). A locked account refuses even
 *    the right password until lockedUntil; attempts during the lock do NOT extend it
 *    (an attacker must not be able to keep a legitimate user locked out forever);
 *  - a successful login resets the counter and the lock.
 */

import crypto from 'crypto';
import prisma from '../config/database.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';

export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_BASE_MS = 15 * 60 * 1000;
export const LOCKOUT_MAX_MS = 24 * 60 * 60 * 1000;

export type LocalLoginFailure =
  | 'INVALID_CREDENTIALS'   // unknown email OR wrong password (indistinguishable)
  | 'ACCOUNT_LOCKED'
  | 'NOT_LOCAL_ACCOUNT'     // exists but has no password (Keycloak-only)
  | 'ACCOUNT_INACTIVE'
  | 'ACCOUNT_PENDING';

export type LocalLoginResult =
  | { ok: true; user: { id: string; email: string; name: string | null; role: string } }
  | { ok: false; code: LocalLoginFailure; lockedUntil?: Date };

/** Lock duration after `failedCount` consecutive failures (a multiple of the threshold). */
export function lockoutDurationMs(failedCount: number): number {
  const lockouts = Math.max(1, Math.floor(failedCount / LOCKOUT_THRESHOLD));
  return Math.min(LOCKOUT_MAX_MS, LOCKOUT_BASE_MS * 2 ** (lockouts - 1));
}

export function isLocked(user: { lockedUntil: Date | null }, now = new Date()): boolean {
  return !!user.lockedUntil && user.lockedUntil.getTime() > now.getTime();
}

/** A real hash nobody knows the password of: verified on the "no hash" paths to equalize timing. */
let dummyHash: string | null = null;
function burnVerification(password: string): void {
  if (!dummyHash) dummyHash = hashPassword(crypto.randomBytes(32).toString('hex'));
  verifyPassword(password, dummyHash);
}

async function auditFailure(email: string, ip: string | undefined, reason: string, userId: string | null = null): Promise<void> {
  await logAudit({
    action: AuditAction.LOGIN_FAILED, category: AuditCategory.AUTH,
    resourceType: 'LocalLogin', resourceId: userId ?? 'unknown', resourceName: email,
    userId, userEmail: email, userIp: ip ?? null, message: `Local login failed: ${reason}`,
  });
}

/**
 * One wrong password against an existing account (login OR password-change check): count it,
 * lock every LOCKOUT_THRESHOLD failures, audit LOGIN_FAILED with the context.
 */
export async function registerFailedAttempt(
  user: { id: string; email: string; failedLoginCount: number }, ip: string | undefined, context: string,
): Promise<{ locked: boolean; lockedUntil: Date | null }> {
  const failed = user.failedLoginCount + 1;
  const locksNow = failed % LOCKOUT_THRESHOLD === 0;
  const lockedUntil = locksNow ? new Date(Date.now() + lockoutDurationMs(failed)) : null;
  await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: failed, lockedUntil } });
  await logAudit({
    action: AuditAction.LOGIN_FAILED, category: AuditCategory.AUTH, resourceType: 'LocalLogin', resourceId: user.id, resourceName: user.email,
    userId: user.id, userEmail: user.email, userIp: ip ?? null,
    message: locksNow ? `${context}, account locked until ${lockedUntil!.toISOString()} (${failed} failures)` : `${context} (${failed} failures)`,
  });
  if (locksNow) console.warn(`[LocalAuth] Account ${user.email} locked until ${lockedUntil!.toISOString()} after ${failed} failures`);
  return { locked: locksNow, lockedUntil };
}

async function recordFailure(user: { id: string; email: string; failedLoginCount: number }, ip: string | undefined): Promise<LocalLoginResult> {
  const r = await registerFailedAttempt(user, ip, 'Local login failed: wrong password');
  return r.locked ? { ok: false, code: 'ACCOUNT_LOCKED', lockedUntil: r.lockedUntil! } : { ok: false, code: 'INVALID_CREDENTIALS' };
}

export async function attemptLocalLogin(rawEmail: string, password: string, ip?: string): Promise<LocalLoginResult> {
  const email = rawEmail.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    burnVerification(password);
    await auditFailure(email, ip, 'unknown account');
    return { ok: false, code: 'INVALID_CREDENTIALS' };
  }
  if (isLocked(user)) {
    burnVerification(password);
    await auditFailure(email, ip, 'account locked', user.id);
    return { ok: false, code: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil! };
  }
  if (!user.passwordHash) {
    burnVerification(password);
    await auditFailure(email, ip, 'not a local account', user.id);
    return { ok: false, code: 'NOT_LOCAL_ACCOUNT' };
  }
  if (!verifyPassword(password, user.passwordHash)) return recordFailure(user, ip);

  if (user.status === 'INACTIVE') { await auditFailure(email, ip, 'account inactive', user.id); return { ok: false, code: 'ACCOUNT_INACTIVE' }; }
  if (user.status === 'PENDING') { await auditFailure(email, ip, 'account pending approval', user.id); return { ok: false, code: 'ACCOUNT_PENDING' }; }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date(), lastLoginIp: ip ?? null, loginCount: { increment: 1 } },
  });
  return { ok: true, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
}
