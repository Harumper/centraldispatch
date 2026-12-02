// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C — usable admins (ACTIVE ADMIN, not break-glass, with a login method valid under the
 * CURRENT flags). The last-admin guards count them, so a SSO-only admin with Keycloak off
 * no longer "saves" the last local admin; the boot check warns, never blocks.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = { id: string; email: string; role: string; status: string; passwordHash: string | null; keycloakId: string | null };
let rows: Row[] = [];
const removed: string[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async ({ where }: { where: { id: string } }) => rows.find(r => r.id === where.id) ?? null,
  findMany: async ({ where }: { where: { role?: string; status?: string; email?: { not: string } } }) =>
    rows.filter(r => (!where.role || r.role === where.role) && (!where.status || r.status === where.status) && (!where.email || r.email !== where.email.not)),
  update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => { const r = rows.find(x => x.id === where.id)!; Object.assign(r, data); return r; },
  delete: async ({ where }: { where: { id: string } }) => { removed.push(where.id); rows = rows.filter(r => r.id !== where.id); return {}; },
} } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: () => (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    Object.defineProperty(req, 'session', { value: { user: { id: 'me', email: 'me@example.test', dbUserId: 'me' } }, configurable: true }); next();
  },
}));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const { isUsableAdmin, hasLoginPath, removesLastUsableAdmin, warnAboutLockout } = await import('../src/utils/adminUsable.js');
const actions = (await import('../src/routes/users/userActions.js')).default;
const app = express(); app.use(express.json()); app.use('/users', actions);

const local = (id: string, extra: Partial<Row> = {}): Row => ({ id, email: `${id}@example.test`, role: 'ADMIN', status: 'ACTIVE', passwordHash: 's:h', keycloakId: null, ...extra });
const sso = (id: string, extra: Partial<Row> = {}): Row => ({ ...local(id), passwordHash: null, keycloakId: `kc-${id}`, ...extra });
const EMERGENCY = { ...local('em'), email: 'emergency@centraldispatch.local' };
const flags = (l: boolean, k: boolean) => { process.env.LOCAL_AUTH_ENABLED = String(l); process.env.KEYCLOAK_ENABLED = String(k); };

beforeEach(() => { rows = []; removed.length = 0; flags(true, true); });

describe('isUsableAdmin / hasLoginPath under the flags', () => {
  it('local, SSO, linked, pending, emergency', () => {
    const F = { local: true, keycloak: false }, K = { local: false, keycloak: true }, BOTH = { local: true, keycloak: true }, NONE = { local: false, keycloak: false };
    expect([isUsableAdmin(local('a'), F), isUsableAdmin(local('a'), K)]).toEqual([true, false]);
    expect([isUsableAdmin(sso('b'), K), isUsableAdmin(sso('b'), F)]).toEqual([true, false]);
    const linked = { ...local('c'), keycloakId: 'kc-c' };
    expect([isUsableAdmin(linked, F), isUsableAdmin(linked, K), isUsableAdmin(linked, NONE)]).toEqual([true, true, false]);
    const pending = { ...local('d'), passwordHash: null };
    expect(isUsableAdmin(pending, BOTH)).toBe(false);            // never signed in: not proven
    expect([hasLoginPath(pending, K), hasLoginPath(pending, F)]).toEqual([true, false]);
    expect(isUsableAdmin(EMERGENCY, BOTH)).toBe(false);          // break-glass is outside the count
    expect(hasLoginPath(EMERGENCY, BOTH)).toBe(false);
    expect(isUsableAdmin({ ...local('e'), status: 'INACTIVE' }, BOTH)).toBe(false);
    expect(isUsableAdmin({ ...local('f'), role: 'OPERATOR' }, BOTH)).toBe(false);
  });
});

describe('last-admin guards count USABLE admins', () => {
  it('Keycloak off: a SSO-only admin does not save the last local admin — demote, deactivate and delete are refused', async () => {
    flags(true, false);
    rows = [local('lastLocal'), sso('ssoAdmin'), EMERGENCY];
    for (const [m, path, body] of [['put', '/users/lastLocal', { role: 'VIEWER' }], ['put', '/users/lastLocal', { status: 'INACTIVE' }], ['delete', '/users/lastLocal', undefined], ['post', '/users/lastLocal/reject', undefined]] as const) {
      const r = await (request(app) as unknown as Record<string, (p: string) => request.Test>)[m](path).send(body ?? {}).expect(400);
      expect(r.body.code).toBe('LAST_USABLE_ADMIN');
    }
    expect(rows.find(r => r.id === 'lastLocal')).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
    expect(removed).toEqual([]);
  });
  it('with Keycloak on the same SSO admin IS usable → the local admin can be demoted', async () => {
    rows = [local('lastLocal'), sso('ssoAdmin')];
    await request(app).put('/users/lastLocal').send({ role: 'VIEWER' }).expect(200);
  });
  it('changes that keep the admin usable, or touch a non-usable account, are always allowed', async () => {
    flags(true, false);
    rows = [local('only'), sso('stranded')];
    await request(app).put('/users/only').send({ name: 'Renamed' }).expect(200);                 // no role/status change
    await request(app).put('/users/only').send({ role: 'ADMIN', status: 'ACTIVE' }).expect(200); // still usable
    await request(app).delete('/users/stranded').expect(200);                                   // not usable anyway
    expect(await removesLastUsableAdmin(rows[0], 'delete')).toBe(true);
  });
});

describe('boot check', () => {
  it('no usable admin → clear warning with the way out; locked-out accounts counted; empty install silent', async () => {
    const lines: string[] = [];
    flags(true, false);
    rows = [sso('a'), sso('b', { role: 'VIEWER' })];
    await warnAboutLockout(l => lines.push(l));
    expect(lines[0]).toMatch(/No administrator can sign in.*KEYCLOAK_ENABLED=false.*enable-emergency/);
    expect(lines[1]).toMatch(/2 active account\(s\) cannot sign in.*1 of them admin/);
    lines.length = 0; rows = [local('ok'), sso('stranded', { role: 'VIEWER' })];
    await warnAboutLockout(l => lines.push(l));
    expect(lines).toEqual([expect.stringMatching(/1 active account\(s\) cannot sign in.*0 of them admin/)]);
    lines.length = 0; rows = [];
    await warnAboutLockout(l => lines.push(l));
    expect(lines).toEqual([]);
  });
});
