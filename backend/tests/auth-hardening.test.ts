// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Auth hardening, lot A:
 *  1. account status enforced at request time (403 ACCOUNT_INACTIVE) — in
 *     requirePermission and in requireAuth; no DB row → not blocked;
 *  2. docker-backends/sync guarded by backends:write (VIEWER 403);
 *  3. every User response goes through USER_PUBLIC_SELECT (no password hash);
 *  5a. lastLoginIp comes from req.ip, a forged X-Forwarded-For is ignored.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, unknown>;
let dbUsers: Row[] = [];
const pick = (row: Row, select?: Record<string, boolean>) => select ? Object.fromEntries(Object.keys(select).map(k => [k, row[k]])) : row;
const userUpdateCalls: Array<{ select?: Record<string, boolean> }> = [];
const fakePrisma = {
  user: {
    findFirst: async ({ where }: { where: { OR: Row[] } }) => dbUsers.find(u => where.OR.some(c => Object.entries(c).every(([k, v]) => u[k] === v))) ?? null,
    findUnique: async ({ where, select }: { where: Row; select?: Record<string, boolean> }) => {
      const u = dbUsers.find(r => Object.entries(where).every(([k, v]) => r[k] === v)); return u ? pick(u, select) : null;
    },
    update: async (args: { where: Row; data: Row; select?: Record<string, boolean> }) => {
      userUpdateCalls.push({ select: args.select });
      const u = dbUsers.find(r => r.id === args.where.id)!; Object.assign(u, args.data); return pick(u, args.select);
    },
    count: async () => dbUsers.length,
  },
  traefikInstance: { findUnique: async () => null },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { syncDockerBackends: async () => [] } }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { AUTH: 'AUTH', SYSTEM: 'SYSTEM' } }));
jest.unstable_mockModule('../src/services/emergencyAccess.js', () => ({ attemptEmergencyLogin: async () => ({ success: false }) }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

// Keycloak callback pieces: only what the /callback handler touches.
const syncUserFromKeycloak = jest.fn(async (_info: unknown, _tokens: unknown, clientIp: string) => ({ user: { id: 'u-kc', status: 'ACTIVE', email: 'kc@example.test', clientIp }, keycloakRoles: [] }));
jest.unstable_mockModule('../src/routes/auth/keycloak.js', () => ({
  getKeycloakConfig: async () => ({ issuer: 'x' }),
  isKeycloakUsable: async () => true,
  syncUserFromKeycloak,
  getApiUrl: () => 'http://api', getFrontendUrl: () => 'http://front',
  generateCodeVerifier: () => 'v', generateCodeChallenge: async () => 'c', generateState: () => 'st', buildAuthorizationUrl: () => 'http://kc',
  handleCallback: async () => ({ access_token: 'at', expires_in: 60 }),
  fetchUserInfo: async () => ({ sub: 'kc-sub', email: 'kc@example.test', name: 'KC' }),
  revokeToken: async () => {},
}));

const { requirePermission } = await import('../src/middleware/roleAuth.js');
const { requireAuth } = await import('../src/middleware/auth.js');
const discovery = (await import('../src/routes/traefik/discovery.js')).default;
const userActions = (await import('../src/routes/users/userActions.js')).default;
const authRoutes = (await import('../src/routes/auth.js')).default;

/** App with a fake session injected from the X-Test-Session header. */
function appWith(session: Row) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { session: Row }).session = { ...session, regenerate: (cb: () => void) => cb(), save: (cb: () => void) => cb() }; next(); });
  app.get('/perm', requirePermission('traefik:read'), (_req, res) => res.json({ ok: true }));
  app.get('/auth-only', requireAuth, (_req, res) => res.json({ ok: true }));
  app.use('/traefik', discovery);
  app.use('/users', userActions);
  app.use('/auth', authRoutes);
  return app;
}
const admin = { id: 'kc-admin', email: 'admin@example.test', dbUserId: 'u-admin' };
const viewer = { id: 'kc-viewer', email: 'viewer@example.test', dbUserId: 'u-viewer' };

beforeEach(() => {
  userUpdateCalls.length = 0; syncUserFromKeycloak.mockClear();
  dbUsers = [
    { id: 'u-admin', keycloakId: 'kc-admin', email: 'admin@example.test', role: 'ADMIN', status: 'ACTIVE', useKeycloakRole: false, emergencyPasswordHash: 'scrypt$SECRET', emergencyExpiresAt: null, name: 'Admin', keycloakRoles: [], lastLoginAt: null, lastLoginIp: null, loginCount: 0, createdBy: null, notes: null, createdAt: new Date(), updatedAt: new Date() },
    { id: 'u-viewer', keycloakId: 'kc-viewer', email: 'viewer@example.test', role: 'VIEWER', status: 'ACTIVE', useKeycloakRole: false, emergencyPasswordHash: null },
  ];
});

describe('1. account status at request time', () => {
  it('ACTIVE passes both gates', async () => {
    const app = appWith({ user: admin });
    await request(app).get('/perm').expect(200);
    await request(app).get('/auth-only').expect(200);
  });
  it('INACTIVE → 403 ACCOUNT_INACTIVE on requirePermission AND on requireAuth', async () => {
    dbUsers[0].status = 'INACTIVE';
    const app = appWith({ user: admin });
    expect((await request(app).get('/perm').expect(403)).body.code).toBe('ACCOUNT_INACTIVE');
    expect((await request(app).get('/auth-only').expect(403)).body.code).toBe('ACCOUNT_INACTIVE');
  });
  it('PENDING is refused too, with its own message', async () => {
    dbUsers[0].status = 'PENDING';
    expect((await request(appWith({ user: admin })).get('/perm').expect(403)).body).toMatchObject({ code: 'ACCOUNT_INACTIVE', status: 'PENDING' });
  });
  it('a session without a DB row (dev fallback / pure Keycloak) is not blocked', async () => {
    const ghost = { id: 'kc-ghost', email: 'ghost@example.test', roles: ['traefik-admin'] };
    const app = appWith({ user: ghost });
    await request(app).get('/auth-only').expect(200);
    const res = await request(app).get('/perm');
    expect(res.status).not.toBe(403 && res.body.code === 'ACCOUNT_INACTIVE' ? 403 : -1); // never ACCOUNT_INACTIVE
    expect(res.body.code).not.toBe('ACCOUNT_INACTIVE');
  });
  it('no session → 401', async () => {
    await request(appWith({})).get('/auth-only').expect(401);
  });
});

describe('2. docker-backends/sync is guarded by backends:write', () => {
  it('VIEWER → 403 FORBIDDEN', async () => {
    const res = await request(appWith({ user: viewer })).post('/traefik/instances/i1/docker-backends/sync').expect(403);
    expect(res.body).toMatchObject({ code: 'FORBIDDEN', required: 'backends:write' });
  });
  it('ADMIN passes the guard and reaches the handler (404: instance unknown in the fake)', async () => {
    await request(appWith({ user: admin })).post('/traefik/instances/i1/docker-backends/sync').expect(404);
  });
});

describe('3. User responses never carry emergencyPasswordHash', () => {
  it.each([
    ['PUT /users/:id', (app: express.Express) => request(app).put('/users/u-viewer').send({ name: 'V2' })],
    ['POST /users/:id/approve', (app: express.Express) => { dbUsers[1].status = 'PENDING'; return request(app).post('/users/u-viewer/approve').send({ role: 'VIEWER' }); }],
    ['POST /users/:id/reject', (app: express.Express) => request(app).post('/users/u-viewer/reject')],
  ])('%s selects the public shape only', async (_label, call) => {
    dbUsers[1].emergencyPasswordHash = 'scrypt$SECRET';
    const res = await call(appWith({ user: admin }));
    expect(res.status).toBeLessThan(300);
    expect(JSON.stringify(res.body)).not.toContain('SECRET');
    expect(res.body).not.toHaveProperty('emergencyPasswordHash');
    expect(res.body).not.toHaveProperty('emergencyExpiresAt');
    expect(res.body).toHaveProperty('email', 'viewer@example.test');
    const select = userUpdateCalls.at(-1)?.select ?? {};
    expect(select).toHaveProperty('role'); expect(select).not.toHaveProperty('emergencyPasswordHash');
  });
});

describe('5a. lastLoginIp comes from req.ip, not X-Forwarded-For', () => {
  it('a forged X-Forwarded-For header does not reach syncUserFromKeycloak', async () => {
    const app = appWith({ codeVerifier: 'v', oauthState: 'st' });
    await request(app).get('/auth/callback?code=abc&state=s').set('X-Forwarded-For', '203.0.113.99').expect(302);
    const ip = syncUserFromKeycloak.mock.calls[0][2];
    expect(ip).not.toBe('203.0.113.99');
    expect(ip).toMatch(/127\.0\.0\.1|::1/);
  });
});
