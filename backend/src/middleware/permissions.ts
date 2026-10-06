// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Permissions & Role Definitions
 * Centralized permission constants and helper functions for RBAC
 */
import { isDelegationEnabled } from '../utils/features.js';

/** Role name type derived from the ROLE_PERMISSIONS keys */
export type RoleName = keyof typeof ROLE_PERMISSIONS;

/** Individual permission string (e.g. 'traefik:write') */
export type Permission = (typeof ROLE_PERMISSIONS)[RoleName][number];

interface RoleInfoEntry {
  name: string;
  description: string;
  level: number;
}

// Permission definitions by role
export const ROLE_PERMISSIONS = {
  ADMIN: [
    // Full access to everything
    'users:read', 'users:write', 'users:delete',
    'settings:read', 'settings:write',
    'traefik:read', 'traefik:write', 'traefik:delete', 'traefik:deploy',
    'traefik:admin', // FEAT-CUSTOMCFG: raw dynamic-config escape hatch — ADMIN only

    'domains:read', 'domains:write', 'domains:delete',
    'routes:read', 'routes:write', 'routes:delete',
    'services:read', 'services:write', 'services:delete',
    'backends:read', 'backends:write', 'backends:delete',
    'dns:read', 'dns:write', 'dns:delete',
    'certificates:read', 'certificates:write', 'certificates:delete',
    'ovh:read', 'ovh:write', 'ovh:delete',
    'backup:read', 'backup:write', 'backup:restore',
    'notifications:read', 'notifications:write', 'notifications:delete',
    'containers:read', 'containers:write', 'containers:update',
    'canvas:read', 'canvas:write',
    'middlewares:read', 'middlewares:write', 'middlewares:delete',
    'import:write'
  ],
  OPERATOR: [
    // Can view, deploy, start, stop - but cannot delete or manage users/settings
    'traefik:read', 'traefik:write', 'traefik:deploy',
    'domains:read', 'domains:write',
    'routes:read', 'routes:write',
    'services:read', 'services:write',
    'backends:read', 'backends:write',
    'dns:read', 'dns:write',
    'certificates:read', 'certificates:write',
    'ovh:read',
    'backup:read',
    'notifications:read',
    'containers:read', 'containers:write', 'containers:update',
    'canvas:read', 'canvas:write',
    'middlewares:read', 'middlewares:write'
  ],
  VIEWER: [
    // Read-only access
    'traefik:read',
    'domains:read',
    'routes:read',
    'services:read',
    'backends:read',
    'dns:read',
    'certificates:read',
    'ovh:read',
    'backup:read',
    'notifications:read',
    'containers:read',
    'canvas:read',
    'middlewares:read'
  ],
  // Delegation: NO global permission. A client is confined by the fail-closed gate
  // (middleware/clientGate.ts) and, from D1, by the perimeter of its granted containers.
  CLIENT: [],
} as const;

// Keycloak role to local role mapping
export const KEYCLOAK_ROLE_MAPPING: Record<string, RoleName> = {
  'traefik-admin': 'ADMIN',
  'traefik-operator': 'OPERATOR',
  'traefik-viewer': 'VIEWER',
  // Fallback mappings
  'admin': 'ADMIN',
  'operator': 'OPERATOR',
  'viewer': 'VIEWER'
};

/**
 * Check if a role has a specific permission
 */
export function roleHasPermission(role: string, permission: string): boolean {
  if (!role) return false;
  const permissions: readonly string[] = ROLE_PERMISSIONS[role as RoleName] || [];
  return permissions.includes(permission);
}

/**
 * Get all permissions for a role
 */
export function getPermissionsForRole(role: string): readonly string[] {
  return ROLE_PERMISSIONS[role as RoleName] || [];
}

/**
 * Get all available roles
 */
export function getAllRoles(): string[] {
  // CLIENT is only offered when the delegation module is on.
  return Object.keys(ROLE_PERMISSIONS).filter((r) => r !== 'CLIENT' || isDelegationEnabled());
}

/**
 * Get role hierarchy information
 */
export function getRoleInfo(): Record<RoleName, RoleInfoEntry> {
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
    },
    CLIENT: {
      name: 'Client',
      description: 'Delegation: sees and operates only the containers granted to it (and their subtree)',
      level: -1
    }
  };
}
