// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B — Keycloak ↔ local account linking (account-takeover fix).
 * 1 known sub → sign-in; 2 same email + email_verified + never linked → link (role, password,
 * status preserved, audited); 3 unverified email OR account linked to another sub → refused,
 * audited, nothing rewritten; 4 unknown email → pending. Plus the takeover scenario itself.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = { id: string; email: string; keycloakId: string | null; passwordHash: string | null; role: string; status: string; name: string | null; useKeycloakRole: boolean; keycloakRoles: string[] };
let rows: Row[] = [];
const updates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
const audits: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async ({ where }: { where: Record<string, unknown> }) => rows.find(r => Object.entries(where).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v)) ?? null,
  count: async () => rows.length,
  create: async ({ data }: { data: Record<string, unknown> }) => { const r = { id: `u${rows.length + 1}`, passwordHash: null, ...data } as unknown as Row; rows.push(r); return r; },
  update: async (a: { where: { id: string }; data: Record<string, unknown> }) => { updates.push(a); const r = rows.find(x => x.id === a.where.id)!; Object.assign(r, { ...a.data, loginCount: undefined }); return r; },
} } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async (a: Record<string, unknown>) => { audits.push(a); },
  AuditAction: { UPDATE: 'UPDATE', LOGIN_FAILED: 'LOGIN_FAILED' }, AuditCategory: { AUTH: 'AUTH' },
}));
const { syncUserFromKeycloak } = await import('../src/services/keycloakUserSync.js');

const admin = (): Row => ({ id: 'adm', email: 'admin@example.test', keycloakId: null, passwordHash: 'salt:hash', role: 'ADMIN', status: 'ACTIVE', name: 'Local Admin', useKeycloakRole: false, keycloakRoles: [] });
const sync = (info: Record<string, unknown>) => syncUserFromKeycloak({ sub: 'kc-new', ...info } as never, { access_token: 'a.e30.c' }, '10.0.0.9');

beforeEach(() => { rows = []; updates.length = 0; audits.length = 0; });

describe('syncUserFromKeycloak — linking rules', () => {
  it('1. known Keycloak id → normal sign-in, email never consulted', async () => {
    rows = [{ ...admin(), keycloakId: 'kc-1' }];
    const r = await sync({ sub: 'kc-1', email: 'whatever@else.test' });
    expect(r.refused).toBeUndefined();
    expect(r.user).toMatchObject({ id: 'adm', keycloakId: 'kc-1', role: 'ADMIN' });
    expect(audits).toEqual([]);
  });

  it('2. same email, email_verified=true, never linked → linked; role, password, status and name preserved; audited', async () => {
    rows = [admin()];
    const r = await sync({ email: 'Admin@Example.test', email_verified: true, name: 'SSO Name' });
    expect(r.refused).toBeUndefined();
    expect(r.user).toMatchObject({ id: 'adm', keycloakId: 'kc-new', role: 'ADMIN', status: 'ACTIVE', passwordHash: 'salt:hash', name: 'Local Admin' });
    expect(updates[0].data).not.toHaveProperty('role');
    expect(updates[0].data).not.toHaveProperty('passwordHash');
    expect(updates[0].data).not.toHaveProperty('status');
    expect(audits[0]).toMatchObject({ action: 'UPDATE', category: 'AUTH', resourceType: 'KeycloakLink', userId: 'adm' });
    expect(audits[0].message).toMatch(/local password kept/);
  });

  it('TAKEOVER scenario: a Keycloak identity with the local admin\'s email but no email_verified does NOT get the account', async () => {
    rows = [admin()];
    for (const claim of [undefined, false, 'true', 1]) {
      const r = await sync({ email: 'admin@example.test', ...(claim === undefined ? {} : { email_verified: claim }) });
      expect(r).toMatchObject({ user: null, refused: 'email_unverified' });
    }
    expect(rows[0].keycloakId).toBeNull();
    expect(updates).toEqual([]);
    expect(audits.every(a => a.action === 'LOGIN_FAILED' && a.resourceType === 'KeycloakLink')).toBe(true);
    expect(audits).toHaveLength(4);
  });

  it('3. account already linked to ANOTHER Keycloak id → refused even with a verified email; the link is never rewritten', async () => {
    rows = [{ ...admin(), keycloakId: 'kc-original' }];
    const r = await sync({ sub: 'kc-intruder', email: 'admin@example.test', email_verified: true });
    expect(r).toMatchObject({ user: null, refused: 'account_conflict' });
    expect(rows[0].keycloakId).toBe('kc-original');
    expect(updates).toEqual([]);
    expect(audits[0]).toMatchObject({ action: 'LOGIN_FAILED', resourceId: 'adm' });
    expect(audits[0].message).toMatch(/already linked to another Keycloak identity/);
  });

  it('4 + TAKEOVER (Lot S): on an EMPTY install the first realm user is NOT promoted — pending like everyone, claim needs the token', async () => {
    const first = await sync({ sub: 'kc-a', email: 'first@example.test', email_verified: true });
    expect(first.user).toMatchObject({ role: 'VIEWER', status: 'PENDING', keycloakId: 'kc-a' });
    const second = await sync({ sub: 'kc-b', email: 'second@example.test', email_verified: false });
    expect(second.user).toMatchObject({ role: 'VIEWER', status: 'PENDING', keycloakId: 'kc-b', useKeycloakRole: true });
  });

  it('the break-glass account is never linked, even to a verified identity carrying its email', async () => {
    rows = [{ ...admin(), id: 'em', email: 'emergency@centraldispatch.local', passwordHash: null, status: 'INACTIVE' }];
    expect(await sync({ email: 'emergency@centraldispatch.local', email_verified: true })).toMatchObject({ user: null, refused: 'account_conflict' });
    expect(rows[0].keycloakId).toBeNull();
    expect(updates).toEqual([]);
  });

  it('identity without any email → refused (cannot link nor create safely)', async () => {
    rows = [admin()];
    expect(await sync({ email: '' })).toMatchObject({ user: null, refused: 'email_missing' });
  });
});
