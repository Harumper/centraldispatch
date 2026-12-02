// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Anti session-fixation on both login paths (Keycloak callback, emergency
 * login): the session is regenerated AFTER a successful auth, the user is
 * written on the NEW session, and save() runs explicitly before the response.
 * On regenerate failure the callback redirects to /login?error=… and no user
 * is written anywhere.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const syncResult: { value: Record<string, unknown> } = { value: {} };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: { findFirst: async () => null, findUnique: async () => null } } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE' }, AuditCategory: { AUTH: 'AUTH' } }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/services/notification/eventNotifiers.js', () => ({ notifySystemError: async () => {} }));
jest.unstable_mockModule('../src/services/emergencyAccess.js', () => ({
  attemptEmergencyLogin: async (email: string) => email === 'emergency@local'
    ? { success: true, user: { id: 'u-em', email, name: 'Break Glass' } } : { success: false, error: 'Invalid' },
}));
jest.unstable_mockModule('../src/routes/auth/keycloak.js', () => ({
  getKeycloakConfig: async () => ({ issuer: 'x' }),
  isKeycloakUsable: async () => true,
  syncUserFromKeycloak: async () => syncResult.value,
  getApiUrl: () => 'http://api', getFrontendUrl: () => 'http://front',
  generateCodeVerifier: () => 'v', generateCodeChallenge: async () => 'c', generateState: () => 'st', buildAuthorizationUrl: () => 'http://kc',
  handleCallback: async () => ({ access_token: 'at', refresh_token: 'rt', expires_in: 60 }),
  fetchUserInfo: async () => ({ sub: 'kc-sub', email: 'kc@example.test', name: 'KC' }),
  revokeToken: async () => {},
}));
const setupState = { needed: false };
jest.unstable_mockModule('../src/services/setupService.js', () => ({ needsSetup: async () => setupState.needed }));
const authRoutes = (await import('../src/routes/auth.js')).default;

/** Fake express-session: regenerate() swaps the object for a fresh one (like the real thing). */
interface FakeSession { id: string; user?: unknown; tokens?: unknown; codeVerifier?: string; oauthState?: string; regenerate: (cb: (e?: Error) => void) => void; save: (cb: (e?: Error) => void) => void }
const calls: string[] = [];
let sessions: FakeSession[] = [];
let regenerateFails = false;
function makeSession(id: string, extra: Partial<FakeSession> = {}): FakeSession {
  const s: FakeSession = {
    id, ...extra,
    regenerate(cb) { calls.push(`regenerate:${s.id}`); if (regenerateFails) return cb(new Error('store down')); const next = makeSession(`${id}-new`); sessions.push(next); Object.assign(holder, { current: next }); cb(); },
    save(cb) { calls.push(`save:${s.id}:${s.user ? 'with-user' : 'no-user'}`); cb(); },
  };
  return s;
}
const holder: { current: FakeSession | null } = { current: null };

function app(initial: FakeSession) {
  holder.current = initial; sessions = [initial];
  const a = express();
  a.use(express.json());
  // Like express-session, `req.session` always points at the current session object.
  a.use((req, _res, next) => { Object.defineProperty(req, 'session', { get: () => holder.current, configurable: true }); next(); });
  a.use('/auth', authRoutes);
  return a;
}

beforeEach(() => { calls.length = 0; regenerateFails = false; syncResult.value = { user: { id: 'u-kc', status: 'ACTIVE' }, keycloakRoles: ['traefik-admin'] }; });

describe('Keycloak callback', () => {
  it('regenerates, writes user+tokens on the NEW session, saves, then redirects', async () => {
    const old = makeSession('sid-old', { codeVerifier: 'pkce', oauthState: 'st' });
    const res = await request(app(old)).get('/auth/callback?code=abc').expect(302);
    expect(res.headers.location).toBe('http://front');

    expect(calls).toEqual(['regenerate:sid-old', 'save:sid-old-new:with-user']);
    expect(old.user).toBeUndefined();                       // nothing on the fixed session
    const fresh = sessions[1];
    expect(fresh.id).toBe('sid-old-new');
    expect(fresh.user).toMatchObject({ id: 'kc-sub', email: 'kc@example.test', dbUserId: 'u-kc' });
    expect(fresh.tokens).toMatchObject({ access_token: 'at', refresh_token: 'rt' });
    expect(fresh.codeVerifier).toBeUndefined();             // consumed before regenerate, not carried over
  });

  it('regenerate failure → redirect to /login?error, no user written anywhere', async () => {
    regenerateFails = true;
    const old = makeSession('sid-old', { codeVerifier: 'pkce', oauthState: 'st' });
    const res = await request(app(old)).get('/auth/callback?code=abc').expect(302);
    expect(res.headers.location).toMatch(/^http:\/\/front\/login\?error=/);
    expect(old.user).toBeUndefined();
    expect(calls).toEqual(['regenerate:sid-old']);
  });
});

describe('Keycloak callback — refused link (Lot B)', () => {
  it('unverified email / account conflict → redirect to /login?error=<reason>, session never regenerated nor written', async () => {
    for (const refused of ['email_unverified', 'account_conflict']) {
      calls.length = 0;
      syncResult.value = { user: null, keycloakRoles: ['traefik-admin'], refused };
      const old = makeSession('old', { codeVerifier: 'v', oauthState: 'st' });
      const res = await request(app(old)).get('/auth/callback?code=abc').expect(302);
      expect(res.headers.location).toBe(`http://front/login?error=${refused}`);
      expect(calls).toEqual([]);
      expect(sessions.every(s => !s.user)).toBe(true);
    }
  });
});

describe('Keycloak callback — pending account during first-run setup (Lot S)', () => {
  it('setup needed → restricted session (claim only) and redirect to /setup; setup done → pending_approval as before', async () => {
    syncResult.value = { user: { id: 'u-p', status: 'PENDING' }, keycloakRoles: [] };
    setupState.needed = true;
    const a = await request(app(makeSession('old', { codeVerifier: 'v', oauthState: 'st' }))).get('/auth/callback?code=abc').expect(302);
    expect(a.headers.location).toBe('http://front/setup');
    expect(holder.current!.user).toMatchObject({ dbUserId: 'u-p' });
    setupState.needed = false; calls.length = 0;
    const b = await request(app(makeSession('old2', { codeVerifier: 'v', oauthState: 'st' }))).get('/auth/callback?code=abc').expect(302);
    expect(b.headers.location).toBe('http://front/login?error=pending_approval');
    expect(calls).toEqual([]);
  });
});

describe('emergency login', () => {
  it('regenerates, writes the emergency user on the NEW session and saves before answering', async () => {
    const old = makeSession('sid-old');
    const res = await request(app(old)).post('/auth/emergency-login').send({ email: 'emergency@local', password: 'x'.repeat(16) }).expect(200);
    expect(res.body).toMatchObject({ success: true, user: { email: 'emergency@local' } });
    expect(calls).toEqual(['regenerate:sid-old', 'save:sid-old-new:with-user']);
    expect(old.user).toBeUndefined();
    expect(sessions[1].user).toMatchObject({ id: 'u-em', emergencyAccess: true, dbUserId: 'u-em' });
  });

  it('failed credentials → 401 and the session is NOT regenerated', async () => {
    const old = makeSession('sid-old');
    await request(app(old)).post('/auth/emergency-login').send({ email: 'nope@local', password: 'x'.repeat(16) }).expect(401);
    expect(calls).toEqual([]);
  });
});
