// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Derived authProvider (no column) for every credential combination, the public shape that
 * never carries the hash, and the role rule: a password session gets the DB role only, even
 * if Keycloak roles were somehow present on the session.
 */
import { describe, it, expect, jest } from '@jest/globals';

const dbRow = { id: 'u1', email: 'a@example.test', role: 'VIEWER', status: 'ACTIVE', useKeycloakRole: true, keycloakId: 'kc-1', keycloakRoles: ['traefik-admin'] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'u1' ? dbRow : null),
  findFirst: async () => dbRow,
} } }));
const { deriveAuthProvider, toPublicUser, highestKeycloakRole, ssoRoleOf } = await import('../src/utils/authProvider.js');
const { getEffectiveRole } = await import('../src/middleware/roleAuth.js');

describe('deriveAuthProvider', () => {
  it('covers the five combinations', () => {
    expect(deriveAuthProvider({ passwordHash: 's:h', keycloakId: null })).toBe('local');
    expect(deriveAuthProvider({ passwordHash: null, keycloakId: 'kc' })).toBe('sso');
    expect(deriveAuthProvider({ passwordHash: 's:h', keycloakId: 'kc' })).toBe('linked');
    expect(deriveAuthProvider({ passwordHash: null, keycloakId: null }, true)).toBe('pending_sso');
    expect(deriveAuthProvider({ passwordHash: null, keycloakId: null }, false)).toBe('none');
    // the break-glass row is never shown as "awaiting SSO"
    expect(deriveAuthProvider({ passwordHash: null, keycloakId: null, email: 'emergency@centraldispatch.local' }, true)).toBe('emergency');
  });
});

describe('public user shape', () => {
  it('drops the hash, adds hasLocalPassword / authProvider / ssoRole', () => {
    const out = toPublicUser({ ...dbRow, passwordHash: 'salt:hash' });
    expect(out).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(out)).not.toContain('salt:hash');
    expect(out).toMatchObject({ hasLocalPassword: true, authProvider: 'linked', role: 'VIEWER', ssoRole: 'ADMIN' });
  });
  it('highest mapped Keycloak role; ssoRole follows useKeycloakRole', () => {
    expect(highestKeycloakRole(['offline_access', 'traefik-viewer', 'Operator'])).toBe('OPERATOR');
    expect(highestKeycloakRole(['offline_access'])).toBeNull();
    expect(ssoRoleOf({ role: 'VIEWER', useKeycloakRole: false, keycloakRoles: ['traefik-admin'] })).toBe('VIEWER');
    expect(ssoRoleOf({ role: 'OPERATOR', useKeycloakRole: true, keycloakRoles: [] })).toBe('OPERATOR');
  });
});

describe('role resolution by login path (linked account: DB VIEWER, Keycloak admin)', () => {
  it('SSO session → Keycloak role', async () => {
    expect(await getEffectiveRole({ id: 'kc-1', email: 'a@example.test', dbUserId: 'u1', roles: ['traefik-admin'] })).toBe('ADMIN');
  });
  it('password session → DB role only, even with Keycloak roles injected on the session', async () => {
    expect(await getEffectiveRole({ id: 'u1', email: 'a@example.test', dbUserId: 'u1', localAuth: true, roles: ['traefik-admin'] })).toBe('VIEWER');
  });
  it('password session whose row vanished → no role at all', async () => {
    expect(await getEffectiveRole({ id: 'gone', email: 'x@example.test', dbUserId: 'gone', localAuth: true })).toBeNull();
  });
});
