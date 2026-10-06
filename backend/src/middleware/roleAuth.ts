// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Role-Based Access Control (RBAC) Middleware
 * Checks user roles and permissions before allowing access
 */
import { Response, NextFunction } from 'express';
import prisma from '../config/database.js';
import {
  ROLE_PERMISSIONS,
  KEYCLOAK_ROLE_MAPPING,
  roleHasPermission,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo
} from './permissions.js';
import type { SessionUser } from '../types/api.js';
import type { UserStatus } from '@prisma/client';
import type { AuthenticatedRequest } from '../types/api.js';

// Re-export everything from permissions.js for backward compatibility
export {
  ROLE_PERMISSIONS,
  KEYCLOAK_ROLE_MAPPING,
  roleHasPermission,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo
};

/** Role + account status, resolved from the DB row loaded once per request. */
export interface EffectiveAccess {
  role: string | null;
  /** Null when the session user has no DB row (dev fallback, pure-Keycloak user). */
  status: UserStatus | null;
}

/** Effective role of a user: Keycloak roles if enabled, else the local role. */
export async function getEffectiveRole(user: SessionUser): Promise<string | null> {
  return (await getEffectiveAccess(user)).role;
}

/** One lookup per REQUEST, shared by the client gate and requirePermission (stored on req, never across requests). */
export function accessFor(req: object, user: SessionUser): Promise<EffectiveAccess> {
  const r = req as { effectiveAccess?: Promise<EffectiveAccess> };
  return (r.effectiveAccess ??= getEffectiveAccess(user));
}

/** Role + account status, so gates refuse a deactivated account at request time (no DB row → status null, not blocked). */
export async function getEffectiveAccess(user: SessionUser): Promise<EffectiveAccess> {
  if (!user) return { role: null, status: null };
  // The session's own row first (every login path sets dbUserId); legacy sessions fall back to sub / email.
  const dbUser = user.dbUserId
    ? await prisma.user.findUnique({ where: { id: user.dbUserId } })
    : await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: user.id },
          { email: user.email?.toLowerCase() }
        ]
      }
    });
  const status: UserStatus | null = dbUser?.status ?? null;
  return { role: resolveRole(user, dbUser), status };
}

function resolveRole(user: SessionUser, dbUser: { role: string; useKeycloakRole: boolean } | null): string | null {
  // Delegation: a CLIENT account stays a CLIENT whatever Keycloak says — never an escalation path.
  if (dbUser?.role === 'CLIENT') return 'CLIENT';
  // A password (or break-glass) session never takes Keycloak roles, whatever the session carries:
  // it gets the role stored in the database, nothing else.
  if (user.localAuth || user.emergencyAccess) return dbUser ? dbUser.role : null;

  // If user doesn't exist in DB or useKeycloakRole is true, derive from Keycloak
  if (!dbUser || dbUser.useKeycloakRole) {
    const keycloakRoles = user.roles || user.keycloakRoles || [];

    // Find the highest privilege role from Keycloak
    for (const kcRole of keycloakRoles) {
      const mappedRole = KEYCLOAK_ROLE_MAPPING[kcRole.toLowerCase()];
      if (mappedRole === 'ADMIN') return 'ADMIN';
    }
    for (const kcRole of keycloakRoles) {
      const mappedRole = KEYCLOAK_ROLE_MAPPING[kcRole.toLowerCase()];
      if (mappedRole === 'OPERATOR') return 'OPERATOR';
    }
    for (const kcRole of keycloakRoles) {
      const mappedRole = KEYCLOAK_ROLE_MAPPING[kcRole.toLowerCase()];
      if (mappedRole === 'VIEWER') return 'VIEWER';
    }

    // If user exists but no Keycloak role found, use local role
    if (dbUser) {
      return dbUser.role;
    }

    // Default for new users
    return 'VIEWER';
  }

  // Use local role from database
  return dbUser.role;
}

/** 403 ACCOUNT_INACTIVE for a deactivated / not-yet-approved account. Returns true when a response was sent. */
export function respondIfInactive(res: Response, status: UserStatus | null): boolean {
  if (status === null || status === 'ACTIVE') return false;
  res.status(403).json({
    error: status === 'PENDING' ? 'Account pending approval' : 'Account is inactive',
    code: 'ACCOUNT_INACTIVE',
    status
  });
  return true;
}

/**
 * Middleware factory to require specific permission
 * Usage: requirePermission('traefik:write')
 */
export function requirePermission(permission: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.session?.user;

      if (!user) {
        res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
        return;
      }

      // Get effective role + account status (one DB lookup)
      const { role, status } = await accessFor(req, user);
      if (respondIfInactive(res, status)) return;

      if (!role) {
        res.status(403).json({
          error: 'No role assigned',
          code: 'NO_ROLE'
        });
        return;
      }

      // Check permission
      if (!roleHasPermission(role, permission)) {
        res.status(403).json({
          error: 'Insufficient permissions',
          code: 'FORBIDDEN',
          required: permission,
          userRole: role
        });
        return;
      }

      // Attach role to request for downstream use
      req.userRole = role;
      next();
    } catch (error: unknown) {
      console.error('Role check error:', error);
      res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
      return;
    }
  };
}

/**
 * Middleware factory to require one of multiple permissions
 * Usage: requireAnyPermission(['traefik:write', 'traefik:deploy'])
 */
export function requireAnyPermission(permissions: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.session?.user;

      if (!user) {
        res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
        return;
      }

      const { role, status } = await accessFor(req, user);
      if (respondIfInactive(res, status)) return;

      if (!role) {
        res.status(403).json({
          error: 'No role assigned',
          code: 'NO_ROLE'
        });
        return;
      }

      // Check if user has any of the required permissions
      const hasPermission = permissions.some(perm => roleHasPermission(role, perm));

      if (!hasPermission) {
        res.status(403).json({
          error: 'Insufficient permissions',
          code: 'FORBIDDEN',
          required: permissions,
          userRole: role
        });
        return;
      }

      req.userRole = role;
      next();
    } catch (error: unknown) {
      console.error('Role check error:', error);
      res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
      return;
    }
  };
}

/**
 * Middleware factory to require a minimum role level
 * Usage: requireRole('OPERATOR') - allows OPERATOR and ADMIN
 */
export function requireRole(minRole: string) {
  const roleHierarchy: Record<string, number> = { 'VIEWER': 0, 'OPERATOR': 1, 'ADMIN': 2 };
  const minLevel = roleHierarchy[minRole] || 0;

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.session?.user;

      if (!user) {
        res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
        return;
      }

      const role = await getEffectiveRole(user);
      const userLevel = roleHierarchy[role ?? ''] || 0;

      if (userLevel < minLevel) {
        res.status(403).json({
          error: 'Insufficient role level',
          code: 'FORBIDDEN',
          required: minRole,
          userRole: role
        });
        return;
      }

      req.userRole = role ?? undefined;
      next();
    } catch (error: unknown) {
      console.error('Role check error:', error);
      res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
      return;
    }
  };
}

/**
 * Middleware to attach user role to request (non-blocking)
 */
export async function attachRole(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = req.session?.user;
    if (user) {
      req.userRole = await getEffectiveRole(user) ?? undefined;
    }
  } catch (error: unknown) {
    console.error('Error attaching role:', error);
  }
  next();
}

export default {
  requirePermission,
  requireAnyPermission,
  requireRole,
  attachRole,
  getEffectiveRole,
  roleHasPermission,
  getPermissionsForRole,
  getAllRoles,
  getRoleInfo,
  ROLE_PERMISSIONS,
  KEYCLOAK_ROLE_MAPPING
};
