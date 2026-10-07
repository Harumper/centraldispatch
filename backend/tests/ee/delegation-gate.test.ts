// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D0 — the fail-closed gate in a real Express app (stub routes; the route-inventory test covers the real table):
 * a CLIENT session reaches only its personal endpoints (everything else 403, guessed ids
 * included), is refused everywhere when the module is off; other roles and anonymous
 * requests are untouched; the role comes from the DB, never from the cookie.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const access = { role: 'CLIENT' as string | null };
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({
  accessFor: async () => ({ role: access.role, status: 'ACTIVE' }),
  getEffectiveAccess: async () => ({ role: access.role, status: 'ACTIVE' }),
  requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(),
  getEffectiveRole: async () => access.role,
  getPermissionsForRole: () => [], getAllRoles: () => [], getRoleInfo: () => ({}),
}));
const { clientGate, pathMatches } = await import('../../src/ee/delegation/clientGate.js');
const U = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';

/** A minimal app: a session (role claimed in the cookie, ignored by the gate) + the gate + stub routes. */
function appWith(sessionRole: string | null) {
  const app = express();
  app.use((req, _res, next) => { if (sessionRole) (req as unknown as { session: object }).session = { user: { id: 'u1', email: 'c@x.test', role: sessionRole, dbUserId: 'u1' } }; next(); });
  app.use(clientGate);
  app.all(/.*/, (_req, res) => { res.json({ reached: true }); });
  return app;
}

beforeEach(() => { process.env.DELEGATION_ENABLED = 'true'; access.role = 'CLIENT'; });
afterEach(() => { delete process.env.DELEGATION_ENABLED; });

describe('clientGate', () => {
  it('CLIENT: personal endpoints pass', async () => {
    const app = appWith('CLIENT');
    for (const [m, p] of [['get', '/api/users/me'], ['get', '/api/auth/me'], ['get', '/api/auth/check'], ['post', '/api/users/me/password'], ['post', '/api/auth/logout'], ['get', '/api/setup/status']] as const) {
      await request(app)[m](p).expect(200);
    }
  });
  it('CLIENT: everything else is 403 CLIENT_FORBIDDEN — lists, guessed ids, settings, users, VPN, delegation admin', async () => {
    const app = appWith('CLIENT');
    for (const [m, p] of [['get', '/api/domains/unassigned'], ['get', '/api/domains/0b5c-guessed-id'], ['put', `/api/domains/${U}`],
      ['delete', `/api/services/${U}`], ['get', `/api/traefik/instances/${U}/config-preview`], ['get', `/api/traefik/instances/${U}/docker-routes`], ['get', '/api/settings'], ['get', '/api/users'],
      ['get', '/api/users/someone-else'], ['put', '/api/users/u1'], ['post', '/api/traefik/instances/x/deploy'], ['get', '/api/vpn'],
      ['get', '/api/ovh/credentials'], ['get', '/api/import/json/export'], ['put', '/api/delegation/users/u1/grants'], ['get', '/api/users/me/../../settings']] as const) {
      const r = await request(app)[m](p);
      expect([p, r.status, r.body.code]).toEqual([p, 403, 'CLIENT_FORBIDDEN']);
    }
  });
  it('D1 scoped reads pass the gate (the handler filters); the entry\'s perm is handed to requirePermission', async () => {
    const app = express();
    app.use((req, _res, next) => { (req as unknown as { session: object }).session = { user: { id: 'u1', dbUserId: 'u1' } }; next(); });
    app.use(clientGate);
    app.all(/.*/, (req, res) => { res.json({ perm: (req as { clientPermission?: string }).clientPermission ?? null }); });
    expect((await request(app).get(`/api/domains/${U}`).expect(200)).body.perm).toBeNull();
    expect((await request(app).get('/api/backends').expect(200)).body.perm).toBe('backends:read');
    await request(app).post('/api/backends').expect(403);
  });
  it('module OFF: a CLIENT is refused everywhere, even /me (DELEGATION_DISABLED)', async () => {
    delete process.env.DELEGATION_ENABLED;
    const r = await request(appWith('CLIENT')).get('/api/users/me').expect(403);
    expect(r.body.code).toBe('DELEGATION_DISABLED');
  });
  it('the role comes from the DB: a cookie claiming ADMIN for a CLIENT account is still caged; a real ADMIN passes', async () => {
    expect((await request(appWith('ADMIN')).get('/api/settings')).status).toBe(403); // DB says CLIENT
    for (const role of ['ADMIN', 'OPERATOR', 'VIEWER']) {
      access.role = role;
      await request(appWith('CLIENT')).get('/api/settings').expect(200); // DB says otherwise → untouched
    }
  });
  it('anonymous requests and CORS preflights are left to the routes own auth', async () => {
    await request(appWith(null)).get('/api/domains').expect(200);
    await request(appWith('CLIENT')).options('/api/domains').expect(200);
  });
  it('a failing role lookup never falls through (500, not next())', async () => {
    jest.resetModules();
    jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ accessFor: async () => { throw new Error('db down'); } }));
    const { clientGate: gate } = await import('../../src/ee/delegation/clientGate.js');
    const app = express();
    app.use((req, _r, next) => { (req as unknown as { session: object }).session = { user: { id: 'u1', email: 'x', dbUserId: 'u1' } }; next(); });
    app.use(gate); app.all(/.*/, (_q, s) => { s.json({ reached: true }); });
    await request(app).get('/api/domains').expect(500);
  });
  it('pathMatches: literal and :param segments only, no prefix or traversal tricks', () => {
    expect(pathMatches('/api/users/me', '/api/users/me/')).toBe(true);
    expect(pathMatches('/api/users/me', '/api/users/me/password')).toBe(false);
    expect(pathMatches('/api/users/me', '/api/users/mee')).toBe(false);
    expect(pathMatches('/api/domains/:id', `/api/domains/${U}`)).toBe(true);
    expect(pathMatches('/api/domains/:id', '/api/domains/abc')).toBe(false); // :param = UUID only
    expect(pathMatches('/api/domains/:id', '/api/domains/unassigned')).toBe(false);
    expect(pathMatches('/api/domains/:id', '/api/domains/')).toBe(false);
  });
});
