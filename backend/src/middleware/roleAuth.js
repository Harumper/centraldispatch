/**
 * Role-Based Access Control (RBAC) Middleware
 * Checks user roles and permissions before allowing access
 */
import prisma from '../config/database.js';

// Permission definitions by role
const ROLE_PERMISSIONS = {
  ADMIN: [
    // Full access to everything
    'users:read', 'users:write', 'users:delete',
    'settings:read', 'settings:write',
    'traefik:read', 'traefik:write', 'traefik:delete', 'traefik:deploy',
    'domains:read', 'domains:write', 'domains:delete',
    'routes:read', 'routes:write', 'routes:delete',
    'services:read', 'services:write', 'services:delete',
    'dns:read', 'dns:write', 'dns:delete',
    'certificates:read', 'certificates:write', 'certificates:delete',
    'ovh:read', 'ovh:write', 'ovh:delete',
    'backup:read', 'backup:write', 'backup:restore',
    'notifications:read', 'notifications:write', 'notifications:delete',
    'containers:read', 'containers:write', 'containers:update',
    'api-keys:read', 'api-keys:write', 'api-keys:delete',
    'canvas:read', 'canvas:write',
    'middlewares:read', 'middlewares:write', 'middlewares:delete',
    'import:write', 'export:read'
  ],
  OPERATOR: [
    // Can view, deploy, start, stop - but cannot delete or manage users/settings
    'traefik:read', 'traefik:write', 'traefik:deploy',
    'domains:read', 'domains:write',
    'routes:read', 'routes:write',
    'services:read', 'services:write',
    'dns:read', 'dns:write',
    'certificates:read', 'certificates:write',
    'ovh:read',
    'backup:read',
    'notifications:read',
    'containers:read', 'containers:write', 'containers:update',
    'canvas:read', 'canvas:write',
    'middlewares:read', 'middlewares:write',
    'export:read'
  ],
  VIEWER: [
    // Read-only access
    'traefik:read',
    'domains:read',
    'routes:read',
    'services:read',
    'dns:read',
    'certificates:read',
    'ovh:read',
    'backup:read',
    'notifications:read',
    'containers:read',
    'canvas:read',
    'middlewares:read',
    'export:read'
  ]
};

// Keycloak role to local role mapping
const KEYCLOAK_ROLE_MAPPING = {
  'traefik-admin': 'ADMIN',
  'traefik-operator': 'OPERATOR',
  'traefik-viewer': 'VIEWER',
  // Fallback mappings
  'admin': 'ADMIN',
  'operator': 'OPERATOR',
  'viewer': 'VIEWER'
};

/**
 * Get the effective role for a user
 * Checks Keycloak roles first if enabled, then falls back to local role
 */
export async function getEffectiveRole(user) {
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
 * Check if a role has a specific permission
 */
export function roleHasPermission(role, permission) {
  if (!role) return false;
  const permissions = ROLE_PERMISSIONS[role] || [];
  return permissions.includes(permission);
}

/**
 * Middleware factory to require specific permission
 * Usage: requirePermission('traefik:write')
 */
export function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const user = req.session?.user;

      if (!user) {
        return res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
      }

      // Get effective role
      const role = await getEffectiveRole(user);

      if (!role) {
        return res.status(403).json({
          error: 'No role assigned',
          code: 'NO_ROLE'
        });
      }

      // Check permission
      if (!roleHasPermission(role, permission)) {
        return res.status(403).json({
          error: 'Insufficient permissions',
          code: 'FORBIDDEN',
          required: permission,
          userRole: role
        });
      }

      // Attach role to request for downstream use
      req.userRole = role;
      next();
    } catch (error) {
      console.error('Role check error:', error);
      return res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
    }
  };
}

/**
 * Middleware factory to require one of multiple permissions
 * Usage: requireAnyPermission(['traefik:write', 'traefik:deploy'])
 */
export function requireAnyPermission(permissions) {
  return async (req, res, next) => {
    try {
      const user = req.session?.user;

      if (!user) {
        return res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
      }

      const role = await getEffectiveRole(user);

      if (!role) {
        return res.status(403).json({
          error: 'No role assigned',
          code: 'NO_ROLE'
        });
      }

      // Check if user has any of the required permissions
      const hasPermission = permissions.some(perm => roleHasPermission(role, perm));

      if (!hasPermission) {
        return res.status(403).json({
          error: 'Insufficient permissions',
          code: 'FORBIDDEN',
          required: permissions,
          userRole: role
        });
      }

      req.userRole = role;
      next();
    } catch (error) {
      console.error('Role check error:', error);
      return res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
    }
  };
}

/**
 * Middleware factory to require a minimum role level
 * Usage: requireRole('OPERATOR') - allows OPERATOR and ADMIN
 */
export function requireRole(minRole) {
  const roleHierarchy = { 'VIEWER': 0, 'OPERATOR': 1, 'ADMIN': 2 };
  const minLevel = roleHierarchy[minRole] || 0;

  return async (req, res, next) => {
    try {
      const user = req.session?.user;

      if (!user) {
        return res.status(401).json({
          error: 'Authentication required',
          code: 'AUTH_REQUIRED'
        });
      }

      const role = await getEffectiveRole(user);
      const userLevel = roleHierarchy[role] || 0;

      if (userLevel < minLevel) {
        return res.status(403).json({
          error: 'Insufficient role level',
          code: 'FORBIDDEN',
          required: minRole,
          userRole: role
        });
      }

      req.userRole = role;
      next();
    } catch (error) {
      console.error('Role check error:', error);
      return res.status(500).json({
        error: 'Role verification failed',
        code: 'ROLE_CHECK_ERROR'
      });
    }
  };
}

/**
 * Middleware to attach user role to request (non-blocking)
 */
export async function attachRole(req, res, next) {
  try {
    const user = req.session?.user;
    if (user) {
      req.userRole = await getEffectiveRole(user);
    }
  } catch (error) {
    console.error('Error attaching role:', error);
  }
  next();
}

/**
 * Get all permissions for a role
 */
export function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}

/**
 * Get all available roles
 */
export function getAllRoles() {
  return Object.keys(ROLE_PERMISSIONS);
}

/**
 * Get role hierarchy information
 */
export function getRoleInfo() {
  return {
    ADMIN: {
      name: 'Administrator',
      description: 'Full access - can manage users, settings, and all resources',
      level: 2
    },
    OPERATOR: {
      name: 'Operator',
      description: 'Can view, deploy, start, stop - but cannot delete or manage users',
      level: 1
    },
    VIEWER: {
      name: 'Viewer',
      description: 'Read-only access to all resources',
      level: 0
    }
  };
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
