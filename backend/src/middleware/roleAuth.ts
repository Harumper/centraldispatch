/**
 * Role-Based Access Control (RBAC) Middleware
 * Checks user roles and permissions before allowing access
 */
import { Request, Response, NextFunction } from 'express';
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

/**
 * Get the effective role for a user
 * Checks Keycloak roles first if enabled, then falls back to local role
 */
export async function getEffectiveRole(user: SessionUser): Promise<string | null> {
  if (!user) return null;

  // Try to find user in database
  const dbUser = await prisma.user.findFirst({
    where: {
      OR: [
        { keycloakId: user.id },
        { email: user.email }
      ]
    }
  });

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

      // Get effective role
      const role = await getEffectiveRole(user);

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

      const role = await getEffectiveRole(user);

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
