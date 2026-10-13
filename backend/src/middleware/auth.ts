// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Authentication Middleware
 * Protects API routes by requiring a valid session
 */
import { Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import { respondIfInactive } from './roleAuth.js';

/**
 * Require authentication for a route
 * Returns 401 if user is not authenticated
 */
export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

/** The only protected call a user with a temporary password may make. */
export function isPasswordChangeRequest(req: Request): boolean {
  return req.method === 'POST' && req.originalUrl.split('?')[0] === '/api/users/me/password';
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Check if user session exists
  if (!req.session?.user) {
    res.status(401).json({
      error: 'Authentication required',
      code: 'AUTH_REQUIRED'
    });
    return;
  }
  // Routes gated by requireAuth alone (no requirePermission) must still refuse
  // a deactivated account at request time. A session without a DB row (dev
  // fallback) is not blocked.
  const dbUserId = req.session.user.dbUserId;
  if (dbUserId) {
    try {
      const dbUser = await prisma.user.findUnique({ where: { id: dbUserId }, select: { status: true, mustChangePassword: true } });
      if (dbUser && respondIfInactive(res, dbUser.status)) return;
      // Temporary password (admin reset / initial password): a PASSWORD session can do nothing but change it.
      // An SSO session of a linked account does not use that password and is not blocked.
      // Sign-out and the auth probes live under /api/auth, which this gate does not cover.
      if (dbUser?.mustChangePassword && req.session.user.localAuth && !isPasswordChangeRequest(req)) {
        res.status(403).json({ error: 'Password change required', code: PASSWORD_CHANGE_REQUIRED });
        return;
      }
    } catch (error: unknown) {
      console.error('[requireAuth] status check failed:', error);
      res.status(500).json({ error: 'Authentication check failed', code: 'AUTH_CHECK_ERROR' });
      return;
    }
  }
  next();
}

/**
 * Optional authentication - attaches user to request if available
 * Does not block unauthenticated requests
 */
export function optionalAuth(req: Request, res: Response, next: NextFunction): void {
  // User info is already attached via session middleware
  // Just continue
  next();
}

/**
 * Auth gate for protected routes: a real session, always. Part C: the former dev auto-login (an ADMIN
 * session with no authentication, behind an environment flag) is GONE — there is no unauthenticated admin path
 * left; local development signs in with the seeded dev admin (src/prisma/devSeed.ts, npm run db:seed).
 * The name is kept for the many mounts that use it.
 */
export async function devModeAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  return requireAuth(req, res, next);
}

export default {
  requireAuth,
  optionalAuth,
  devModeAuth
};
