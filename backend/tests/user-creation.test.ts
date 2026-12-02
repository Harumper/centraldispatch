// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A — admin creates local (password) or SSO-only users. Local: temporary password
 * returned ONCE (only its hash stored), must-change, DB-managed role; refused when local auth
 * is off. SSO: pre-approval without password; refused when Keycloak is off. users:write
 * required, provider required (strict schema), audited, hash never in a response.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, unknown> & { id: string; email: string };
let rows: Row[] = [];
const audits: Array<Record<string, unknown>> = [];
const PUBLIC_KEYS = ['id', 'email', 'name', 'role', 'status', 'keycloakId', 'keycloakRoles', 'useKeycloakRole', 'mustChangePassword'];
const pick = (r: Row, select?: Record<string, boolean>) => (select ? Object.fromEntries(Object.keys(select).filter(k => select[k]).map(k => [k, r[k] ?? null])) : r);
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async ({ where, select }: { where: Record<string, unknown>; select?: Record<string, boolean> }) => {
    const r = rows.find(x => Object.entries(where).every(([k, v]) => x[k] === v)); return r ? pick(r, select) : null;
  },
  create: async ({ data }: { data: Record<string, unknown> }) => {
    const r = { id: `u${rows.length + 1}`, keycloakId: null, keycloakRoles: [], passwordHash: null, mustChangePassword: false, ...data } as Row; rows.push(r); return r;
  },
} } }));
jest.unstable_mockModule('../src/utils/password.js', () => ({
  hashPassword: (pw: string) => `h:${pw}`, verifyPassword: () => false, passwordRejection: () => null,
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async (a: Record<string, unknown>) => { audits.push(a); },
  AuditAction: { CREATE: 'CREATE', LOGIN_FAILED: 'LOGIN_FAILED', PASSWORD_CHANGE: 'PASSWORD_CHANGE', PASSWORD_RESET: 'PASSWORD_RESET', ACCOUNT_UNLOCK: 'ACCOUNT_UNLOCK' },
  AuditCategory: { AUTH: 'AUTH' },
}));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    Object.defineProperty(req, 'session', { value: { user: { id: 'adm', email: 'admin@example.test', dbUserId: 'adm' } }, configurable: true });
    return String(req.headers['x-perms'] ?? '').split(',').includes(perm) ? next() : res.status(403).json({ error: 'FORBIDDEN' });
  },
  getEffectiveRole: async () => 'ADMIN', accessSummary: async () => ({ role: 'ADMIN', permissions: [], scoped: false }), getPermissionsForRole: () => [], getAllRoles: () => [], getRoleInfo: () => null,
}));
const usersRoutes = (await import('../src/routes/users/users.js')).default;
const app = express(); app.use(express.json()); app.use('/users', usersRoutes);
const post = (body: Record<string, unknown>) => request(app).post('/users').set('x-perms', 'users:write').send(body);

beforeEach(() => { rows = []; audits.length = 0; process.env.LOCAL_AUTH_ENABLED = 'true'; process.env.KEYCLOAK_ENABLED = 'true'; });

describe('POST /users — local', () => {
  it('creates a local account: temporary password returned once, only its hash stored, must-change, DB role, ACTIVE, audited', async () => {
    const r = await post({ provider: 'local', email: 'Bob@Example.test', name: 'Bob', role: 'OPERATOR', useKeycloakRole: true }).expect(201);
    const temp = r.body.temporaryPassword as string;
    expect(temp).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(r.body).toMatchObject({ email: 'bob@example.test', role: 'OPERATOR', status: 'ACTIVE', authProvider: 'local', hasLocalPassword: true, mustChangePassword: true, useKeycloakRole: false });
    expect(r.body).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(r.body)).not.toContain('h:');
    expect(rows[0]).toMatchObject({ passwordHash: `h:${temp}`, mustChangePassword: true, useKeycloakRole: false, createdBy: 'admin@example.test' });
    expect(audits[0]).toMatchObject({ action: 'CREATE', category: 'AUTH', resourceType: 'User', userId: 'adm' });
    expect(String(audits[0].message)).not.toContain(temp);
  });
  it('a later read of the user never carries the temporary password nor the hash', async () => {
    const r = await post({ provider: 'local', email: 'carol@example.test' }).expect(201);
    const again = await request(app).get(`/users/${r.body.id}`).set('x-perms', 'users:read').expect(200);
    expect(again.body).not.toHaveProperty('temporaryPassword');
    expect(again.body).not.toHaveProperty('passwordHash');
    expect(again.body).toMatchObject({ authProvider: 'local', mustChangePassword: true });
  });
  it('refused (400 LOCAL_AUTH_DISABLED) when local auth is off; nothing created', async () => {
    process.env.LOCAL_AUTH_ENABLED = 'false';
    expect((await post({ provider: 'local', email: 'x@example.test' }).expect(400)).body.code).toBe('LOCAL_AUTH_DISABLED');
    expect(rows).toEqual([]);
  });
});

describe('POST /users — sso', () => {
  it('pre-approves without any password (pending first SSO sign-in), role source Keycloak by default', async () => {
    const r = await post({ provider: 'sso', email: 'dana@example.test', role: 'VIEWER' }).expect(201);
    expect(r.body).not.toHaveProperty('temporaryPassword');
    expect(r.body).toMatchObject({ authProvider: 'pending_sso', hasLocalPassword: false, useKeycloakRole: true, status: 'ACTIVE' });
    expect(rows[0].passwordHash).toBeNull();
  });
  it('refused (400 KEYCLOAK_DISABLED) when Keycloak is off', async () => {
    process.env.KEYCLOAK_ENABLED = 'false';
    expect((await post({ provider: 'sso', email: 'x@example.test' }).expect(400)).body.code).toBe('KEYCLOAK_DISABLED');
    expect(rows).toEqual([]);
  });
});

describe('POST /users — guards', () => {
  it('403 without users:write; provider required and strict; duplicate email refused', async () => {
    await request(app).post('/users').send({ provider: 'local', email: 'x@example.test' }).expect(403);
    await post({ email: 'x@example.test' }).expect(400);
    await post({ provider: 'both', email: 'x@example.test' }).expect(400);
    await post({ provider: 'local', email: 'x@example.test', passwordHash: 'evil' }).expect(400);
    await post({ provider: 'local', email: 'x@example.test' }).expect(201);
    expect((await post({ provider: 'sso', email: 'X@example.test' }).expect(400)).body.code).toBe('EMAIL_TAKEN');
    expect(rows).toHaveLength(1);
  });
});
