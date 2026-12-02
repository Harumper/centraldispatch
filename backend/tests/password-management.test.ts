// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Password management (Lot 2): self-change (current password verified, strength rules,
 * other sessions revoked), admin reset (temporary password returned once, target sessions
 * revoked, local defaults applied, forbidden without users:write, never on oneself),
 * admin unlock. The hash never appears in a response.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type DbUser = { id: string; email: string; keycloakId: string | null; passwordHash: string | null; useKeycloakRole: boolean; failedLoginCount: number; lockedUntil: Date | null; mustChangePassword: boolean };
let users: DbUser[] = [];
const updates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
const sessionDeletes: Array<Record<string, unknown>> = [];
const audits: Array<Record<string, unknown>> = [];

jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  user: {
    findUnique: async ({ where }: { where: { id: string } }) => users.find(u => u.id === where.id) ?? null,
    update: async (a: { where: { id: string }; data: Record<string, unknown> }) => {
      updates.push(a);
      const u = users.find(x => x.id === a.where.id)!;
      for (const [k, v] of Object.entries(a.data)) if (k !== 'passwordHash' || typeof v === 'string') (u as unknown as Record<string, unknown>)[k] = v;
      return u;
    },
  },
  userSession: { deleteMany: async (a: { where: Record<string, unknown> }) => { sessionDeletes.push(a.where); return { count: 1 }; } },
} }));
jest.unstable_mockModule('../src/utils/password.js', () => ({
  hashPassword: (pw: string) => `h:${pw}`,
  verifyPassword: (pw: string, stored: string) => stored === `h:${pw}`,
  passwordRejection: (pw: string) => (pw.length < 12 ? 'Password must be at least 12 characters' : pw === 'password1234' ? 'Password is too common' : null),
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async (a: Record<string, unknown>) => { audits.push(a); },
  AuditAction: { LOGIN_FAILED: 'LOGIN_FAILED', PASSWORD_CHANGE: 'PASSWORD_CHANGE', PASSWORD_RESET: 'PASSWORD_RESET', ACCOUNT_UNLOCK: 'ACCOUNT_UNLOCK' }, AuditCategory: { AUTH: 'AUTH' },
}));
// Permission gate honours an x-perms header so both the 403 and the happy path are exercised.
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (req: express.Request, res: express.Response, next: express.NextFunction) =>
    String(req.headers['x-perms'] ?? '').split(',').includes(perm) ? next() : res.status(403).json({ error: 'FORBIDDEN' }),
}));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const { createPasswordRouter, changePasswordLimiter } = await import('../src/routes/users/password.js');
const passwordRoutes = createPasswordRouter({ changeLimiter: (_r, _s, next) => next() });
const { generateTemporaryPassword, LOCAL_ACCOUNT_DEFAULTS } = await import('../src/services/passwordManagement.js');

const app = express(); app.use(express.json());
// Session: the caller identifies as `x-me` (user id); sessionID fixed.
app.use((req, _res, next) => {
  const me = users.find(u => u.id === req.headers['x-me']);
  Object.defineProperty(req, 'session', { value: me ? { user: { id: me.id, email: me.email, dbUserId: me.id } } : {}, configurable: true });
  Object.defineProperty(req, 'sessionID', { value: 'sid-current', configurable: true });
  next();
});
app.use('/users', passwordRoutes);
const asAdmin = (r: request.Test) => r.set('x-me', 'admin').set('x-perms', 'users:write');

beforeEach(() => {
  process.env.LOCAL_AUTH_ENABLED = 'true';
  users = [
    { id: 'admin', email: 'admin@example.test', keycloakId: null, passwordHash: 'h:admin-current-pass', useKeycloakRole: false, failedLoginCount: 0, lockedUntil: null, mustChangePassword: false },
    { id: 'bob', email: 'bob@example.test', keycloakId: null, passwordHash: 'h:bob-current-pass!', useKeycloakRole: true, failedLoginCount: 0, lockedUntil: null, mustChangePassword: false },
    { id: 'kc', email: 'kc@example.test', keycloakId: 'sub-kc', passwordHash: null, useKeycloakRole: true, failedLoginCount: 0, lockedUntil: null, mustChangePassword: false },
  ];
  updates.length = 0; sessionDeletes.length = 0; audits.length = 0;
});

describe('POST /users/me/password (self-change)', () => {
  it('right current password + strong new one → hash replaced, passwordChangedAt set, mustChangePassword cleared, other sessions revoked, audited', async () => {
    const r = await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'bob-current-pass!', newPassword: 'mauve-teapot-orbit-47' }).expect(200);
    expect(r.body).toEqual({ success: true });
    expect(updates[0]).toMatchObject({ where: { id: 'bob' }, data: { passwordHash: 'h:mauve-teapot-orbit-47', mustChangePassword: false, failedLoginCount: 0, lockedUntil: null } });
    expect(updates[0].data.passwordChangedAt).toBeInstanceOf(Date);
    expect(sessionDeletes[0]).toEqual({ sess: { path: ['user', 'dbUserId'], equals: 'bob' }, sid: { not: 'sid-current' } });
    expect(audits.at(-1)).toMatchObject({ action: 'PASSWORD_CHANGE', userId: 'bob' });
  });
  it('wrong current password → 401 INVALID_CURRENT_PASSWORD, counted like a failed login, password untouched', async () => {
    const r = await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'nope', newPassword: 'mauve-teapot-orbit-47' }).expect(401);
    expect(r.body.code).toBe('INVALID_CURRENT_PASSWORD');
    expect(updates).toEqual([{ where: { id: 'bob' }, data: { failedLoginCount: 1, lockedUntil: null } }]);
    expect(audits[0]).toMatchObject({ action: 'LOGIN_FAILED', userId: 'bob' });
    expect(audits[0].message).toMatch(/Password change refused/);
  });
  it('5th wrong current password → 423 ACCOUNT_LOCKED and EVERY session of the user revoked; then even the right one is refused', async () => {
    for (let i = 0; i < 4; i++) await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: `nope-${i}`, newPassword: 'mauve-teapot-orbit-47' }).expect(401);
    const r = await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'nope-5', newPassword: 'mauve-teapot-orbit-47' }).expect(423);
    expect(r.body.code).toBe('ACCOUNT_LOCKED');
    expect(new Date(r.body.lockedUntil).getTime()).toBeGreaterThan(Date.now());
    expect(sessionDeletes).toEqual([{ sess: { path: ['user', 'dbUserId'], equals: 'bob' } }]);
    updates.length = 0;
    await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'bob-current-pass!', newPassword: 'mauve-teapot-orbit-47' }).expect(423);
    expect(updates).toEqual([]);
  });
  it('dedicated limiter: 10 attempts per 15 min per ACCOUNT, other accounts unaffected', async () => {
    const lim = express();
    lim.use((req, _res, next) => { Object.defineProperty(req, 'session', { value: { user: { dbUserId: String(req.headers['x-me']) } }, configurable: true }); next(); });
    lim.post('/x', changePasswordLimiter, (_req, res) => { res.json({ ok: true }); });
    for (let i = 0; i < 10; i++) await request(lim).post('/x').set('x-me', 'carol').expect(200);
    expect((await request(lim).post('/x').set('x-me', 'carol').expect(429)).body.code).toBe('RATE_LIMITED');
    await request(lim).post('/x').set('x-me', 'dave').expect(200);
  });
  it('weak new password → 400 WEAK_PASSWORD with the reason; same as current → refused too', async () => {
    const weak = await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'bob-current-pass!', newPassword: 'short' }).expect(400);
    expect(weak.body).toEqual({ error: 'Password must be at least 12 characters', code: 'WEAK_PASSWORD' });
    const same = await request(app).post('/users/me/password').set('x-me', 'bob').send({ currentPassword: 'bob-current-pass!', newPassword: 'bob-current-pass!' }).expect(400);
    expect(same.body.error).toMatch(/must differ/);
    expect(updates).toEqual([]);
  });
  it('Keycloak-only account → 409 NOT_LOCAL_ACCOUNT; no session → 400', async () => {
    expect((await request(app).post('/users/me/password').set('x-me', 'kc').send({ currentPassword: 'x', newPassword: 'mauve-teapot-orbit-47' }).expect(409)).body.code).toBe('NOT_LOCAL_ACCOUNT');
    await request(app).post('/users/me/password').send({ currentPassword: 'x', newPassword: 'mauve-teapot-orbit-47' }).expect(400);
  });
});

describe('POST /users/:id/reset-password (admin)', () => {
  it('without users:write → 403, nothing happens', async () => {
    await request(app).post('/users/bob/reset-password').set('x-me', 'bob').send({}).expect(403);
    expect(updates).toEqual([]);
  });
  it('generates a temporary password returned ONCE, stores only its hash, forces a change, clears the lockout, applies local defaults, revokes every target session, audits the admin', async () => {
    const r = await asAdmin(request(app).post('/users/bob/reset-password')).send({}).expect(200);
    const temp = r.body.temporaryPassword as string;
    expect(temp).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(r.body).toEqual({ success: true, temporaryPassword: temp });
    expect(updates[0]).toMatchObject({ where: { id: 'bob' }, data: { passwordHash: `h:${temp}`, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null, ...LOCAL_ACCOUNT_DEFAULTS } });
    expect(JSON.stringify(r.body)).not.toContain('h:');
    expect(sessionDeletes[0]).toEqual({ sess: { path: ['user', 'dbUserId'], equals: 'bob' } });
    expect(audits.at(-1)).toMatchObject({ action: 'PASSWORD_RESET', userId: 'admin', userEmail: 'admin@example.test', resourceId: 'bob' });
  });
  it('a chosen password is used instead (strength-checked), nothing returned but success', async () => {
    const r = await asAdmin(request(app).post('/users/bob/reset-password')).send({ password: 'chosen-by-admin-xyz' }).expect(200);
    expect(r.body).toEqual({ success: true });
    expect(updates[0].data.passwordHash).toBe('h:chosen-by-admin-xyz');
    expect((await asAdmin(request(app).post('/users/bob/reset-password')).send({ password: 'password1234' }).expect(400)).body.code).toBe('WEAK_PASSWORD');
  });
  it('refuses oneself (400 SELF_RESET), an account with no credential at all (409) and an unknown id (404)', async () => {
    expect((await asAdmin(request(app).post('/users/admin/reset-password')).send({}).expect(400)).body.code).toBe('SELF_RESET');
    users.push({ id: 'bare', email: 'bare@example.test', keycloakId: null, passwordHash: null, useKeycloakRole: true, failedLoginCount: 0, lockedUntil: null, mustChangePassword: false });
    expect((await asAdmin(request(app).post('/users/bare/reset-password')).send({}).expect(409)).body.code).toBe('NOT_LOCAL_ACCOUNT');
    await asAdmin(request(app).post('/users/ghost/reset-password')).send({}).expect(404);
    expect(updates).toEqual([]);
  });
  it('SSO-only account → INITIAL password: temporary one returned once, account linked, must-change, useKeycloakRole unchanged, its SSO sessions kept, audited as initial', async () => {
    const r = await asAdmin(request(app).post('/users/kc/reset-password')).send({}).expect(200);
    const temp = r.body.temporaryPassword as string;
    expect(temp).toMatch(/^[A-Za-z0-9_-]{20}$/);
    expect(updates[0].data).toMatchObject({ passwordHash: `h:${temp}`, mustChangePassword: true });
    expect(updates[0].data).not.toHaveProperty('useKeycloakRole');
    expect(users.find(u => u.id === 'kc')).toMatchObject({ keycloakId: 'sub-kc', useKeycloakRole: true, passwordHash: `h:${temp}` });
    expect(sessionDeletes).toEqual([]);
    expect(String(audits.at(-1)!.message)).toMatch(/Initial local password.*linked/);
  });
  it('local auth OFF → 403 LOCAL_AUTH_DISABLED for both the initial password and a reset', async () => {
    process.env.LOCAL_AUTH_ENABLED = 'false';
    expect((await asAdmin(request(app).post('/users/kc/reset-password')).send({}).expect(403)).body.code).toBe('LOCAL_AUTH_DISABLED');
    expect((await asAdmin(request(app).post('/users/bob/reset-password')).send({}).expect(403)).body.code).toBe('LOCAL_AUTH_DISABLED');
    expect(updates).toEqual([]);
  });
  it('generateTemporaryPassword is random and long enough', () => {
    const a = generateTemporaryPassword(), b = generateTemporaryPassword();
    expect(a).not.toBe(b); expect(a.length).toBe(20);
  });
});

describe('POST /users/:id/unlock (admin)', () => {
  it('clears failedLoginCount and lockedUntil and audits; 403 without permission; 404 unknown', async () => {
    Object.assign(users[1], { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 600_000) });
    await asAdmin(request(app).post('/users/bob/unlock')).expect(200);
    expect(updates[0]).toEqual({ where: { id: 'bob' }, data: { failedLoginCount: 0, lockedUntil: null } });
    expect(audits.at(-1)).toMatchObject({ action: 'ACCOUNT_UNLOCK', userId: 'admin', resourceId: 'bob' });
    expect(audits.at(-1)!.message).toMatch(/5 failed attempts/);
    await request(app).post('/users/bob/unlock').set('x-me', 'bob').expect(403);
    await asAdmin(request(app).post('/users/ghost/unlock')).expect(404);
  });
});
