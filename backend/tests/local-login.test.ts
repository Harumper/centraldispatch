// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Local login (Lot 1): identical 401 for unknown email and wrong password (both burn one
 * scrypt verification), DB-backed lockout every 5 failures with a doubling duration,
 * locked account refuses the right password, success resets counters and regenerates
 * the session, hash never in responses, /providers reflects the env flags.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type DbUser = { id: string; email: string; name: string | null; role: string; status: string; passwordHash: string | null; failedLoginCount: number; lockedUntil: Date | null };
let users: DbUser[] = [];
const updates: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
const verifyCalls: string[] = [];
const audits: Array<Record<string, unknown>> = [];

jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: {
  findUnique: async ({ where }: { where: { email: string } }) => users.find(u => u.email === where.email) ?? null,
  update: async (a: { where: { id: string }; data: Record<string, unknown> }) => {
    updates.push(a);
    const u = users.find(x => x.id === a.where.id)!;
    for (const [k, v] of Object.entries(a.data)) if (k in u) (u as unknown as Record<string, unknown>)[k] = v;
    return u;
  },
} } }));
// Deterministic "scrypt": a stored hash is `h:<password>`; every call is counted.
jest.unstable_mockModule('../src/utils/password.js', () => ({
  hashPassword: (pw: string) => `h:${pw}`,
  verifyPassword: (pw: string, stored: string) => { verifyCalls.push(stored); return stored === `h:${pw}`; },
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async (a: Record<string, unknown>) => { audits.push(a); },
  AuditAction: { CREATE: 'CREATE', LOGIN_FAILED: 'LOGIN_FAILED' }, AuditCategory: { AUTH: 'AUTH' },
}));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
// K1: /providers reports keycloak = flag AND discovery; the discovery outcome is simulated here.
const kcUsable = { value: true };
jest.unstable_mockModule('../src/routes/auth/keycloak.js', () => ({ isKeycloakUsable: async () => kcUsable.value }));

const localRoutes = (await import('../src/routes/auth/local.js')).default;
const { lockoutDurationMs, LOCKOUT_THRESHOLD } = await import('../src/services/localAuth.js');

/** Fake express-session: regenerate() swaps the object for a fresh one. */
interface FakeSession { id: string; user?: Record<string, unknown>; regenerate: (cb: (e?: Error) => void) => void; save: (cb: (e?: Error) => void) => void }
const calls: string[] = [];
const holder: { current: FakeSession | null } = { current: null };
function makeSession(id: string): FakeSession {
  const s: FakeSession = {
    id,
    regenerate(cb) { calls.push(`regenerate:${s.id}`); holder.current = makeSession(`${id}-new`); cb(); },
    save(cb) { calls.push(`save:${s.id}:${s.user ? 'with-user' : 'no-user'}`); cb(); },
  };
  return s;
}
const app = express(); app.use(express.json());
app.use((req, _res, next) => { Object.defineProperty(req, 'session', { get: () => holder.current, configurable: true }); next(); });
app.use('/auth', localRoutes);
const login = (email: string, password: string) => request(app).post('/auth/login/local').send({ email, password });

beforeEach(() => {
  users = [
    { id: 'u1', email: 'alice@example.test', name: 'Alice', role: 'ADMIN', status: 'ACTIVE', passwordHash: 'h:correct horse battery staple', failedLoginCount: 0, lockedUntil: null },
    { id: 'u2', email: 'kc@example.test', name: 'KC', role: 'VIEWER', status: 'ACTIVE', passwordHash: null, failedLoginCount: 0, lockedUntil: null },
    { id: 'u3', email: 'off@example.test', name: 'Off', role: 'VIEWER', status: 'INACTIVE', passwordHash: 'h:correct horse battery staple', failedLoginCount: 0, lockedUntil: null },
  ];
  updates.length = 0; verifyCalls.length = 0; audits.length = 0; calls.length = 0;
  holder.current = makeSession('pre');
  process.env.LOCAL_AUTH_ENABLED = 'true'; process.env.KEYCLOAK_ENABLED = 'false';
});

describe('POST /auth/login/local', () => {
  it('right password + ACTIVE → session regenerated, user written on the NEW session, counters reset, no hash in the body', async () => {
    users[0].failedLoginCount = 3;
    const r = await login('Alice@Example.test', 'correct horse battery staple').expect(200);
    expect(r.body).toEqual({ success: true, user: { email: 'alice@example.test', name: 'Alice' } });
    expect(JSON.stringify(r.body)).not.toMatch(/h:|passwordHash/);
    expect(calls).toEqual(['regenerate:pre', 'save:pre-new:with-user']);
    expect(holder.current!.user).toMatchObject({ id: 'u1', email: 'alice@example.test', dbUserId: 'u1', localAuth: true });
    expect(updates[0].data).toMatchObject({ failedLoginCount: 0, lockedUntil: null, loginCount: { increment: 1 } });
    expect(audits.at(-1)).toMatchObject({ action: 'CREATE', category: 'AUTH', resourceType: 'LocalLogin', userId: 'u1' });
  });

  it('unknown email and wrong password → IDENTICAL 401 body, and each path burns exactly one verification', async () => {
    const unknown = await login('nobody@example.test', 'whatever-password').expect(401);
    const wrong = await login('alice@example.test', 'wrong-password-here').expect(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(unknown.body).toEqual({ error: 'Authentication failed', code: 'INVALID_CREDENTIALS' });
    expect(verifyCalls).toHaveLength(2);
    expect(verifyCalls[0]).toMatch(/^h:/);                       // dummy hash, not the user's
    expect(verifyCalls[1]).toBe('h:correct horse battery staple');
    expect(audits.filter(a => a.action === 'LOGIN_FAILED')).toHaveLength(2);
    expect(calls).toEqual([]);                                     // no session touched on failure
  });

  it('wrong password increments failedLoginCount and audits LOGIN_FAILED with the IP', async () => {
    await login('alice@example.test', 'nope-nope-nope').expect(401);
    expect(updates[0]).toEqual({ where: { id: 'u1' }, data: { failedLoginCount: 1, lockedUntil: null } });
    expect(audits[0]).toMatchObject({ action: 'LOGIN_FAILED', category: 'AUTH', userEmail: 'alice@example.test', userId: 'u1' });
    expect(audits[0].userIp).toBeTruthy();
  });

  it(`${LOCKOUT_THRESHOLD}th failure locks for 15 min → 401 ACCOUNT_LOCKED; the right password is then refused and the lock is NOT extended`, async () => {
    for (let i = 0; i < LOCKOUT_THRESHOLD - 1; i++) await login('alice@example.test', 'nope').expect(401);
    const before = Date.now();
    const r = await login('alice@example.test', 'nope').expect(401);
    expect(r.body.code).toBe('ACCOUNT_LOCKED');
    const until = new Date(r.body.lockedUntil).getTime();
    expect(until - before).toBeGreaterThanOrEqual(15 * 60_000 - 1000);
    expect(until - before).toBeLessThanOrEqual(15 * 60_000 + 5000);
    expect(users[0].failedLoginCount).toBe(LOCKOUT_THRESHOLD);

    updates.length = 0;
    const locked = await login('alice@example.test', 'correct horse battery staple').expect(401);
    expect(locked.body).toEqual({ error: 'Authentication failed', code: 'ACCOUNT_LOCKED', lockedUntil: r.body.lockedUntil });
    expect(updates).toEqual([]);                                   // no counter / lock change while locked
    expect(calls).toEqual([]);
  });

  it('lockout duration doubles every threshold and caps at 24 h', () => {
    expect(lockoutDurationMs(5)).toBe(15 * 60_000);
    expect(lockoutDurationMs(10)).toBe(30 * 60_000);
    expect(lockoutDurationMs(15)).toBe(60 * 60_000);
    expect(lockoutDurationMs(5 * 20)).toBe(24 * 3600_000);
  });

  it('an expired lock no longer blocks: the right password logs in and clears everything', async () => {
    users[0].failedLoginCount = 5; users[0].lockedUntil = new Date(Date.now() - 1000);
    await login('alice@example.test', 'correct horse battery staple').expect(200);
    expect(users[0]).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
  });

  it('Keycloak-only account (no hash) → 401 NOT_LOCAL_ACCOUNT after one burned verification', async () => {
    const r = await login('kc@example.test', 'anything-at-all').expect(401);
    expect(r.body.code).toBe('NOT_LOCAL_ACCOUNT');
    expect(verifyCalls).toHaveLength(1);
    expect(updates).toEqual([]);
  });

  it('right password but INACTIVE → 401 ACCOUNT_INACTIVE, no session', async () => {
    const r = await login('off@example.test', 'correct horse battery staple').expect(401);
    expect(r.body.code).toBe('ACCOUNT_INACTIVE');
    expect(calls).toEqual([]);
  });

  it('LOCAL_AUTH_ENABLED=false → 403 LOCAL_AUTH_DISABLED before any lookup', async () => {
    process.env.LOCAL_AUTH_ENABLED = 'false';
    const r = await login('alice@example.test', 'correct horse battery staple').expect(403);
    expect(r.body.code).toBe('LOCAL_AUTH_DISABLED');
    expect(verifyCalls).toEqual([]);
  });
});

describe('GET /auth/providers', () => {
  it('keycloak = flag AND discovery OK (public, no secret)', async () => {
    kcUsable.value = true;
    process.env.KEYCLOAK_ENABLED = 'true'; delete process.env.LOCAL_AUTH_ENABLED;
    expect((await request(app).get('/auth/providers').expect(200)).body).toEqual({ keycloak: true, keycloakUnavailable: false, local: false });
    process.env.LOCAL_AUTH_ENABLED = 'true';
    expect((await request(app).get('/auth/providers').expect(200)).body).toEqual({ keycloak: true, keycloakUnavailable: false, local: true });
    process.env.KEYCLOAK_ENABLED = 'false'; delete process.env.LOCAL_AUTH_ENABLED;
    expect((await request(app).get('/auth/providers').expect(200)).body).toEqual({ keycloak: false, keycloakUnavailable: false, local: true });
  });
  it('flag on but discovery failing → no button (keycloak false), flagged unavailable, local login still offered', async () => {
    kcUsable.value = false;
    process.env.KEYCLOAK_ENABLED = 'true'; process.env.LOCAL_AUTH_ENABLED = 'true';
    expect((await request(app).get('/auth/providers').expect(200)).body).toEqual({ keycloak: false, keycloakUnavailable: true, local: true });
    kcUsable.value = true;
  });
});
