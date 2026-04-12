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
 * Check if Keycloak is enabled
 * In dev mode (Keycloak disabled), auto-create session on first request
 */
export async function devModeAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const keycloakEnabled = process.env.KEYCLOAK_ENABLED === 'true';

  // If Keycloak is enabled, require proper auth
  if (keycloakEnabled) {
    return requireAuth(req, res, next);
  }

  // Block dev-mode auto-login in production
  if (process.env.NODE_ENV === 'production') {
    return requireAuth(req, res, next);
  }

  // Dev mode: auto-create session if not exists
  if (!req.session?.user) {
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
