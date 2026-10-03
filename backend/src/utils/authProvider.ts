// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Derived (never stored) facts about how a user signs in. The truth is which credentials
 * the row carries: a column would duplicate keycloakId / passwordHash and could drift.
 */
import { KEYCLOAK_ROLE_MAPPING } from '../middleware/permissions.js';
import { EMERGENCY_EMAIL } from '../config/emergencyAccount.js';
import { hasLoginPath } from './adminUsable.js';

export type AuthProvider = 'local' | 'sso' | 'linked' | 'pending_sso' | 'none' | 'emergency';

/**
 * local = password only · sso = Keycloak only · linked = both · pending_sso = neither yet,
 * Keycloak on (pre-approved, waits for the first SSO sign-in) · none = no way to sign in ·
 * emergency = the break-glass account (own hash and CLI-enabled login, never linked to an IdP).
 */
export function deriveAuthProvider(
  u: { passwordHash: string | null; keycloakId: string | null; email?: string },
  keycloakEnabled: boolean = process.env.KEYCLOAK_ENABLED === 'true',
): AuthProvider {
  if (u.email === EMERGENCY_EMAIL) return 'emergency';
  if (u.passwordHash && u.keycloakId) return 'linked';
  if (u.passwordHash) return 'local';
  if (u.keycloakId) return 'sso';
  return keycloakEnabled ? 'pending_sso' : 'none';
}

const RANK = ['ADMIN', 'OPERATOR', 'VIEWER'] as const;

/** Highest application role granted by a set of Keycloak roles, or null when none maps. */
export function highestKeycloakRole(roles: readonly string[] | undefined): string | null {
  const mapped = new Set((roles ?? []).map((r) => KEYCLOAK_ROLE_MAPPING[r.toLowerCase()]).filter(Boolean));
  return RANK.find((r) => mapped.has(r)) ?? null;
}

/** Role of an SSO session (Keycloak roles when useKeycloakRole) — a password session always gets `role`. */
export function ssoRoleOf(u: { role: string; useKeycloakRole: boolean; keycloakRoles: string[] }): string {
  return u.useKeycloakRole ? highestKeycloakRole(u.keycloakRoles) ?? u.role : u.role;
}

/** Strip the hash and add the derived fields; the only shape a user row may leave the API in. */
export function toPublicUser<T extends { email: string; passwordHash: string | null; keycloakId: string | null; role: string; useKeycloakRole: boolean; keycloakRoles: string[] }>(row: T) {
  const { passwordHash, ...rest } = row;
  const authProvider = deriveAuthProvider(row);
  // hasAccess: a way in exists under the CURRENT flags (the break-glass row is outside this notion).
  return { ...rest, hasLocalPassword: !!passwordHash, authProvider, ssoRole: ssoRoleOf(row), hasAccess: authProvider === 'emergency' || hasLoginPath(row) };
}
