/**
 * First-run setup (Lot 3): status is public and never carries the token; POST /admin needs
 * the install token (403 without / wrong), creates the first admin ONCE in a serialized
 * transaction (409 if an active admin exists), local with useKeycloakRole=false, opens a
 * regenerated session and consumes the token; weak passwords are refused; with Keycloak
 * only, the local path answers 403 and status reflects auth; /complete is protected and
 * records setupCompletedAt. The hash never appears in a response.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type DbUser = { id: string; email: string; name: string | null; role: string; status: string; passwordHash?: string | null; useKeycloakRole?: boolean };
let users: DbUser[] = [];
let settings: Record<string, unknown> = { setupCompletedAt: null };
const audits: Array<Record<string, unknown>> = [];
const settingsWrites: Array<Record<string, unknown>> = [];
const txLog: string[] = [];
const model = {
  count: async ({ where }: { where: { role?: string; status?: string; createdBy?: string } }) => where.createdBy
    ? users.filter(u => (u as unknown as { createdBy?: string }).createdBy === where.createdBy).length
    : users.filter(u => u.status === where.status && (!where.role || u.role === where.role) && u.email !== 'emergency@centraldispatch.local').length,
  findUnique: async ({ where }: { where: { email: string } }) => users.find(u => u.email === where.email) ?? null,
  create: async ({ data }: { data: Record<string, unknown> }) => { const u = { id: `u${users.length + 1}`, ...data } as unknown as DbUser; users.push(u); return u; },
};
const db = {
  user: model,
  appSettings: { upsert: async (a: Record<string, unknown>) => { settingsWrites.push(a); return {}; } },
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ user: model, $executeRaw: async () => { txLog.push('lock'); return 1; } }),
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => settings, refreshSettings: async () => settings }));
jest.unstable_mockModule('../src/utils/password.js', () => ({
  hashPassword: (pw: string) => `h:${pw}`,
  verifyPassword: () => false,
  passwordRejection: (pw: string) => (pw.length < 12 ? 'Password must be at least 12 characters' : null),
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({
  logAudit: async (a: Record<string, unknown>) => { audits.push(a); },
  AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', LOGIN_FAILED: 'LOGIN_FAILED' }, AuditCategory: { AUTH: 'AUTH', SYSTEM: 'SYSTEM' },
}));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/middleware/auth.js', () => ({ devModeAuth: (req: express.Request, res: express.Response, next: express.NextFunction) => (req.headers['x-me'] ? next() : res.status(401).json({ error: 'Authentication required' })) }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (req: express.Request, res: express.Response, next: express.NextFunction) =>
    String(req.headers['x-perms'] ?? '').split(',').includes(perm) ? next() : res.status(403).json({ error: 'FORBIDDEN' }),
}));

const { createSetupRouter } = await import('../src/routes/setup.js');
const setupRoutes = createSetupRouter({ adminLimiter: (_r, _s, next) => next() });
const setup = await import('../src/services/setupService.js');

interface FakeSession { id: string; user?: Record<string, unknown>; regenerate: (cb: (e?: Error) => void) => void; save: (cb: (e?: Error) => void) => void }
const calls: string[] = [];
const holder: { current: FakeSession | null } = { current: null };
function makeSession(id: string): FakeSession {
  const s: FakeSession = { id, regenerate(cb) { calls.push(`regenerate:${s.id}`); holder.current = makeSession(`${id}-new`); cb(); }, save(cb) { calls.push(`save:${s.id}:${s.user ? 'with-user' : 'no-user'}`); cb(); } };
  return s;
}
const app = express(); app.use(express.json());
app.use((req, _res, next) => {
  Object.defineProperty(req, 'session', { get: () => holder.current, configurable: true });
  if (req.headers['x-me']) holder.current!.user = { id: 'adm', email: 'adm@example.test', dbUserId: 'adm' };
  next();
});
app.use('/setup', setupRoutes);
const body = (token: string, extra: Record<string, unknown> = {}) => ({ email: 'Owner@Example.test', name: 'Owner', password: 'correct horse battery staple', token, ...extra });

beforeEach(() => {
  users = []; settings = { setupCompletedAt: null }; audits.length = 0; settingsWrites.length = 0; txLog.length = 0; calls.length = 0;
  holder.current = makeSession('pre'); setup.clearInstallToken();
  process.env.LOCAL_AUTH_ENABLED = 'true'; process.env.KEYCLOAK_ENABLED = 'false';
});

describe('GET /setup/status', () => {
  it('empty DB → needsSetup true with the auth flags, and never the token', async () => {
    const token = setup.issueInstallToken();
    const r = await request(app).get('/setup/status').expect(200);
    expect(r.body).toEqual({ needsSetup: true, setupCompleted: false, auth: { keycloak: false, local: true } });
    expect(JSON.stringify(r.body)).not.toContain(token);
  });
  it('an active user (migrated install) → false even with setupCompletedAt null; emergency account alone does not count', async () => {
    users = [{ id: 'e', email: 'emergency@centraldispatch.local', name: null, role: 'ADMIN', status: 'ACTIVE' }];
    expect((await request(app).get('/setup/status')).body.needsSetup).toBe(true);
    users.push({ id: 'k', email: 'kc@example.test', name: null, role: 'VIEWER', status: 'ACTIVE' });
    expect((await request(app).get('/setup/status')).body.needsSetup).toBe(false);
  });
  it('setupCompletedAt set → needsSetup false, setupCompleted true', async () => {
    settings = { setupCompletedAt: new Date() };
    expect((await request(app).get('/setup/status')).body).toMatchObject({ needsSetup: false, setupCompleted: true });
  });
  it('mid-wizard (admin exists, not completed) → needsSetup false but setupCompleted false: the UI resumes the wizard', async () => {
    users = [{ id: 'a', email: 'owner@example.test', name: null, role: 'ADMIN', status: 'ACTIVE', createdBy: 'setup' } as DbUser];
    expect((await request(app).get('/setup/status')).body).toMatchObject({ needsSetup: false, setupCompleted: false });
  });
});

describe('POST /setup/admin', () => {
  it('no token issued, or a wrong token → 403 INVALID_TOKEN, nothing created, refusal audited', async () => {
    expect((await request(app).post('/setup/admin').send(body('anything')).expect(403)).body.code).toBe('INVALID_TOKEN');
    setup.issueInstallToken();
    expect((await request(app).post('/setup/admin').send(body('wrong-token')).expect(403)).body.code).toBe('INVALID_TOKEN');
    expect(users).toEqual([]);
    expect(audits.filter(a => a.action === 'LOGIN_FAILED')).toHaveLength(2);
    expect(calls).toEqual([]);
  });
  it('right token → 201, admin created local (ADMIN/ACTIVE/useKeycloakRole=false, email lower-cased), session regenerated, token consumed, no hash in body', async () => {
    const token = setup.issueInstallToken();
    const r = await request(app).post('/setup/admin').send(body(token)).expect(201);
    expect(r.body).toEqual({ success: true, user: { email: 'owner@example.test', name: 'Owner' } });
    expect(JSON.stringify(r.body)).not.toMatch(/h:|passwordHash/);
    expect(users[0]).toMatchObject({ email: 'owner@example.test', role: 'ADMIN', status: 'ACTIVE', useKeycloakRole: false, passwordHash: 'h:correct horse battery staple', createdBy: 'setup' });
    expect(txLog).toEqual(['lock']);                             // advisory lock taken inside the transaction
    expect(calls).toEqual(['regenerate:pre', 'save:pre-new:with-user']);
    expect(holder.current!.user).toMatchObject({ id: 'u1', dbUserId: 'u1', localAuth: true });
    expect(setup.hasInstallToken()).toBe(false);
    expect(setup.verifyInstallToken(token)).toBe(false);
    // second call: the install is no longer empty
    holder.current = makeSession('again');
    expect((await request(app).post('/setup/admin').send(body(token)).expect(409)).body.code).toBe('SETUP_DONE');
  });
  it('anti-race: an active admin appearing inside the transaction → 409 ADMIN_EXISTS, nothing created', async () => {
    const token = setup.issueInstallToken();
    db.$transaction = async (fn) => { users.push({ id: 'race', email: 'race@example.test', name: null, role: 'ADMIN', status: 'ACTIVE' }); return fn({ user: model, $executeRaw: async () => 1 }); };
    const r = await request(app).post('/setup/admin').send(body(token)).expect(409);
    expect(r.body.code).toBe('ADMIN_EXISTS');
    expect(users).toHaveLength(1);
    expect(setup.hasInstallToken()).toBe(true);                 // not consumed on failure
    db.$transaction = async (fn) => fn({ user: model, $executeRaw: async () => { txLog.push('lock'); return 1; } });
  });
  it('weak password → 400 WEAK_PASSWORD, token kept so the operator can retry', async () => {
    const token = setup.issueInstallToken();
    const r = await request(app).post('/setup/admin').send(body(token, { password: 'short' })).expect(400);
    expect(r.body).toEqual({ error: 'Password must be at least 12 characters', code: 'WEAK_PASSWORD' });
    expect(setup.hasInstallToken()).toBe(true);
  });
  it('Keycloak only (local off) → status says so and the local path answers 403 LOCAL_AUTH_DISABLED', async () => {
    process.env.KEYCLOAK_ENABLED = 'true'; delete process.env.LOCAL_AUTH_ENABLED;
    expect((await request(app).get('/setup/status')).body).toEqual({ needsSetup: true, setupCompleted: false, auth: { keycloak: true, local: false } });
    const token = setup.issueInstallToken();
    expect((await request(app).post('/setup/admin').send(body(token)).expect(403)).body.code).toBe('LOCAL_AUTH_DISABLED');
    expect(users).toEqual([]);
  });
});

describe('announceInstallToken', () => {
  it('prints a 32-char token while setup is needed, the Keycloak hint when local is off, nothing once set up', async () => {
    const lines: string[] = [];
    await setup.announceInstallToken(l => lines.push(l));
    expect(lines.join('\n')).toMatch(/FIRST-RUN SETUP/);
    const printed = lines.join('\n').match(/\n║\s+([A-Za-z0-9_-]{32})\s+║/)![1];
    expect(setup.verifyInstallToken(printed)).toBe(true);
    lines.length = 0; delete process.env.LOCAL_AUTH_ENABLED; process.env.KEYCLOAK_ENABLED = 'true';
    await setup.announceInstallToken(l => lines.push(l));
    expect(lines.join('\n')).toMatch(/Keycloak/);
    lines.length = 0; users = [{ id: 'k', email: 'kc@example.test', name: null, role: 'VIEWER', status: 'ACTIVE' }];
    await setup.announceInstallToken(l => lines.push(l));
    expect(lines).toEqual([]);
  });
});

describe('POST /setup/complete', () => {
  it('401 without session, 403 without settings:write, 200 sets setupCompletedAt and audits', async () => {
    await request(app).post('/setup/complete').expect(401);
    await request(app).post('/setup/complete').set('x-me', '1').expect(403);
    const r = await request(app).post('/setup/complete').set('x-me', '1').set('x-perms', 'settings:write').expect(200);
    expect(r.body.success).toBe(true);
    expect(settingsWrites[0]).toMatchObject({ where: { id: 'default' } });
    expect((settingsWrites[0].update as { setupCompletedAt: Date }).setupCompletedAt).toBeInstanceOf(Date);
    expect(audits.at(-1)).toMatchObject({ action: 'UPDATE', category: 'SYSTEM', userEmail: 'adm@example.test' });
  });
});

describe('stampExistingInstall (boot protection of pre-wizard installs)', () => {
  const run = async () => { const lines: string[] = []; const stamped = await setup.stampExistingInstall(l => lines.push(l)); return { stamped, lines }; };
  it('active users, none created by the setup, not completed → setupCompletedAt stamped once and logged', async () => {
    users = [{ id: 'k', email: 'kc@example.test', name: null, role: 'ADMIN', status: 'ACTIVE' }];
    const { stamped, lines } = await run();
    expect(stamped).toBe(true);
    expect((settingsWrites[0].update as { setupCompletedAt: Date }).setupCompletedAt).toBeInstanceOf(Date);
    expect(lines[0]).toMatch(/Existing installation \(1 active user/);
  });
  it('a setup-created admin (fresh install mid-wizard) → left alone, the wizard resumes', async () => {
    users = [{ id: 'a', email: 'owner@example.test', name: null, role: 'ADMIN', status: 'ACTIVE', createdBy: 'setup' } as DbUser];
    expect((await run()).stamped).toBe(false);
    expect(settingsWrites).toEqual([]);
  });
  it('empty install, emergency-only, or already completed → nothing', async () => {
    expect((await run()).stamped).toBe(false);
    users = [{ id: 'e', email: 'emergency@centraldispatch.local', name: null, role: 'ADMIN', status: 'ACTIVE' }];
    expect((await run()).stamped).toBe(false);
    users = [{ id: 'k', email: 'kc@example.test', name: null, role: 'ADMIN', status: 'ACTIVE' }]; settings = { setupCompletedAt: new Date() };
    expect((await run()).stamped).toBe(false);
    expect(settingsWrites).toEqual([]);
  });
});
