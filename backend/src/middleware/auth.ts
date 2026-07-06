/**
 * Authentication Middleware
 * Protects API routes by requiring a valid session
 */
import { Request, Response, NextFunction } from 'express';
import prisma from '../config/database.js';

/**
 * Require authentication for a route
 * Returns 401 if user is not authenticated
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  // Check if user session exists
  if (!req.session?.user) {
    res.status(401).json({
      error: 'Authentication required',
      code: 'AUTH_REQUIRED'
    });
    return;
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
 * Whether the dev auto-login backdoor is active. FAIL-CLOSED: it grants an
 * ADMIN session with no authentication, so it is OFF unless ALL of the
 * following hold — the opt-in is explicit, dedicated, and independent of any
 * other flag:
 *   - ALLOW_DEV_AUTOLOGIN === 'true'  (explicit, dedicated opt-in)
 *   - KEYCLOAK_ENABLED   !== 'true'   (real auth backend takes priority)
 *   - NODE_ENV           !== 'production' (never in production, even if opted in)
 * With no env set (a fresh clone), this returns false → requireAuth (401).
 */
export function isDevAutoLoginActive(): boolean {
  return process.env.ALLOW_DEV_AUTOLOGIN === 'true'
    && process.env.KEYCLOAK_ENABLED !== 'true'
    && process.env.NODE_ENV !== 'production';
}

/**
 * Auth gate for protected routes. Requires a real session UNLESS the dev
 * auto-login backdoor is explicitly enabled (see isDevAutoLoginActive), in
 * which case an ADMIN session is auto-created for local development.
 */
export async function devModeAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Keycloak always takes priority: real auth required.
  if (process.env.KEYCLOAK_ENABLED === 'true') {
    return requireAuth(req, res, next);
  }

  // FAIL-CLOSED: without the explicit, non-production dev opt-in, deny by
  // default. Absence of config = secure (401), never an open ADMIN session.
  if (!isDevAutoLoginActive()) {
    return requireAuth(req, res, next);
  }

  // Dev auto-login (explicitly enabled): auto-create an ADMIN session if none.
  if (!req.session?.user) {
    console.warn('[DevModeAuth] ⚠️  DEV AUTO-LOGIN ACTIVE — granting an ADMIN session WITHOUT authentication. NEVER enable ALLOW_DEV_AUTOLOGIN on a production or internet-exposed instance.');
    try {
      // Ensure dev user exists in database
      let devUser = await prisma.user.findUnique({
        where: { email: 'dev@localhost' }
      });

      if (!devUser) {
        devUser = await prisma.user.create({
          data: {
            email: 'dev@localhost',
            name: 'Developer (Dev Mode)',
            role: 'ADMIN',
            status: 'ACTIVE',
            useKeycloakRole: false
          }
        });
      }

      req.session.user = {
        id: devUser.id,
        email: devUser.email,
        name: devUser.name ?? undefined,
        devMode: true,
        dbUserId: devUser.id
      };
    } catch (error: unknown) {
      console.error('[DevModeAuth] Error creating dev user:', error);
      // Fallback to simple session
      req.session.user = {
        id: 'dev-user',
        email: 'dev@localhost',
        name: 'Developer (Dev Mode)',
        devMode: true
      };
    }
  }

  next();
}

export default {
  requireAuth,
  optionalAuth,
  devModeAuth
};
