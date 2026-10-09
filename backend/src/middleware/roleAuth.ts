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
import { isDelegationEnabled } from '../utils/features.js';
import { delegationHooks } from '../eeRegistry.js';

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
  /**
   * Delegation: a VIEWER / OPERATOR account with granted containers, while the delegation module
   * is on — confined to that perimeter (ee gate + utils/scope.ts). Never an ADMIN, never a CLIENT
   * (which has its own path). Empty perimeter, module off or core edition: false = global access.
   */
  scoped: boolean;
}

const scopingActive = (): boolean => isDelegationEnabled() && delegationHooks() !== null;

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
  if (!user) return { role: null, status: null, scoped: false };
  // The session's own row first (every login path sets dbUserId); legacy sessions fall back to sub / email.
  const grants = { _count: { select: { instanceGrants: true } } } as const;
  const dbUser = user.dbUserId
    ? await prisma.user.findUnique({ where: { id: user.dbUserId }, include: grants })
    : await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: user.id },
          { email: user.email?.toLowerCase() }
        ]
      },
      include: grants
    });
  const status: UserStatus | null = dbUser?.status ?? null;
  const role = resolveRole(user, dbUser);
  const scoped = !!dbUser && dbUser.role !== 'ADMIN' && role !== 'CLIENT'
    && (dbUser._count?.instanceGrants ?? 0) > 0 && scopingActive(); // ?. : test doubles may omit _count
  // A scoped account is capped at OPERATOR whatever Keycloak says: an IdP admin role must never lift
  // the perimeter an admin set here (the counterpart of « a CLIENT stays a CLIENT »).
  return { role: scoped && role === 'ADMIN' ? 'OPERATOR' : role, status, scoped };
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

/** Deletes a scoped OPERATOR may run inside its perimeter (vouched by the delegation gate, exclusive resources only). */
const SCOPED_DELETES = ['domains:delete', 'routes:delete', 'services:delete', 'backends:delete'];

/**
 * What the UI is told about the session's access: role, permissions and whether it is scoped.
 * Informational only — every check is server-side (gate, scope guards, requirePermission).
 */
export async function accessSummary(req: object, user: SessionUser): Promise<{ role: string | null; permissions: string[]; scoped: boolean }> {
  const { role, scoped } = await accessFor(req, user);
  const permissions: string[] = [...getPermissionsForRole(role || 'VIEWER')];
  return { role, scoped, permissions: scoped && role === 'OPERATOR' ? [...permissions, ...SCOPED_DELETES] : permissions };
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
 * A CLIENT holds no global permission; it passes a requirePermission check only for the one
 * permission its allow-list entry vouches for on this route (set by the delegation gate). A scoped
 * OPERATOR is vouched the same way for the in-perimeter deletes its role lacks globally.
 */
function gateVouched(req: AuthenticatedRequest, access: EffectiveAccess, permissions: string[]): boolean {
  const vouched = (req as { clientPermission?: string }).clientPermission;
  return (access.role === 'CLIENT' || access.scoped) && !!vouched && permissions.includes(vouched);
}

/** Shared body of requirePermission / requireAnyPermission: auth, account status, role, permission. */
function permissionGate(permissions: string[], required: string | string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.session?.user;
      if (!user) {
        res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
        return;
      }
      // Effective role + account status (one DB lookup per request)
      const access = await accessFor(req, user);
      const { role, status } = access;
      if (respondIfInactive(res, status)) return;
      if (!role) {
        res.status(403).json({ error: 'No role assigned', code: 'NO_ROLE' });
        return;
      }
      const allowed = permissions.some((perm) => roleHasPermission(role, perm)) || gateVouched(req, access, permissions);
      if (!allowed) {
        res.status(403).json({ error: 'Insufficient permissions', code: 'FORBIDDEN', required, userRole: role });
        return;
      }
      // Attach role to request for downstream use
      req.userRole = role;
      next();
    } catch (error: unknown) {
      console.error('Role check error:', error);
      res.status(500).json({ error: 'Role verification failed', code: 'ROLE_CHECK_ERROR' });
    }
  };
}

/**
 * Middleware factory to require specific permission
 * Usage: requirePermission('traefik:write')
 */
export function requirePermission(permission: string) {
  return permissionGate([permission], permission);
}

/**
 * Middleware factory to require one of multiple permissions
 * Usage: requireAnyPermission(['traefik:write', 'traefik:deploy'])
 */
export function requireAnyPermission(permissions: string[]) {
  return permissionGate(permissions, permissions);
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
