// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * S3 — OIDC state (CSRF): /auth/login issues a random state, stores it in the session and
 * puts it in the authorization URL; the callback REQUIRES it and the library compares it
 * to the state Keycloak returns (alongside PKCE). A missing session state → session_lost;
 * a mismatched state → rejected, no user written. Real keycloak.ts over a mocked
 * openid-client, so the wiring under test is the app's own.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

jest.unstable_mockModule('openid-client', () => ({
  discovery: async () => ({ serverMetadata: () => ({ issuer: 'https://kc.example/realms/r' }) }),
  randomPKCECodeVerifier: () => 'verif-1', calculatePKCECodeChallenge: async () => 'chal-1',
  randomState: () => 'state-123',
  buildAuthorizationUrl: (_c: unknown, p: Record<string, string>) => new URL(`https://kc.example/auth?state=${p.state}&code_challenge=${p.code_challenge}&redirect_uri=${encodeURIComponent(p.redirect_uri)}`),
  // Mirrors the real library contract: throws unless the URL's state equals expectedState.
  authorizationCodeGrant: async (_c: unknown, url: URL, opts: { expectedState?: string }) => {
    if (!opts.expectedState || url.searchParams.get('state') !== opts.expectedState) throw new Error('unexpected "state" response parameter value');
    return { access_token: 'at', refresh_token: 'rt', expires_in: 60 };
  },
  fetchUserInfo: async () => ({ sub: 'kc-sub', email: 'kc@example.test', name: 'KC' }),
  tokenRevocation: async () => {}, skipSubjectCheck: Symbol('subject'),
}));
jest.unstable_mockModule('../src/services/keycloakUserSync.js', () => ({
  syncUserFromKeycloak: async () => ({ user: { id: 'u-kc', status: 'ACTIVE' }, keycloakRoles: [], refused: null }),
}));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: { findFirst: async () => null, findUnique: async () => null } } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE' }, AuditCategory: { AUTH: 'AUTH' } }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/services/emergencyAccess.js', () => ({ attemptEmergencyLogin: async () => ({ success: false, error: 'no' }) }));
jest.unstable_mockModule('../src/services/setupService.js', () => ({ needsSetup: async () => false }));

process.env.KEYCLOAK_ENABLED = 'true';
process.env.KEYCLOAK_URL = 'https://kc.example';
process.env.KEYCLOAK_REALM = 'r';
process.env.KEYCLOAK_CLIENT_ID = 'cd';
const authRoutes = (await import('../src/routes/auth.js')).default;

interface Sess { id: string; user?: unknown; codeVerifier?: string; oauthState?: string; regenerate: (cb: (e?: Error) => void) => void; save: (cb: (e?: Error) => void) => void }
const holder: { current: Sess | null } = { current: null };
function makeSession(id: string, extra: Partial<Sess> = {}): Sess {
  const s: Sess = { id, ...extra,
    regenerate(cb) { holder.current = makeSession(`${id}-new`); cb(); },
    save(cb) { cb(); } };
  return s;
}
function app(initial: Sess) {
  holder.current = initial;
  const a = express();
  a.use((req, _res, next) => { Object.defineProperty(req, 'session', { get: () => holder.current, configurable: true }); next(); });
  a.use('/auth', authRoutes);
  return a;
}
beforeEach(() => { holder.current = null; });

describe('OIDC state', () => {
  it('login stores the state in the session and sends the SAME one to Keycloak', async () => {
    const s = makeSession('sid');
    const res = await request(app(s)).get('/auth/login').expect(302);
    expect(s.oauthState).toBe('state-123');
    expect(s.codeVerifier).toBe('verif-1');
    expect(res.headers.location).toContain('state=state-123');
  });
  it('normal roundtrip: callback with the issued state → signed in, state consumed (single use)', async () => {
    const s = makeSession('sid', { codeVerifier: 'verif-1', oauthState: 'state-123' });
    const res = await request(app(s)).get('/auth/callback?code=abc&state=state-123').expect(302);
    expect(res.headers.location).not.toContain('error=');
    expect((holder.current as Sess).user).toMatchObject({ id: 'kc-sub' });
    expect(s.oauthState).toBeUndefined();
    expect(s.codeVerifier).toBeUndefined();
  });
  it('forged callback (different state) → rejected, no user written', async () => {
    const s = makeSession('sid', { codeVerifier: 'verif-1', oauthState: 'state-123' });
    const res = await request(app(s)).get('/auth/callback?code=abc&state=evil').expect(302);
    expect(res.headers.location).toContain('error=');
    expect(holder.current).toBe(s); // never regenerated
    expect(s.user).toBeUndefined();
  });
  it('callback without a stored state (cold session) → session_lost', async () => {
    const s = makeSession('sid', { codeVerifier: 'verif-1' });
    const res = await request(app(s)).get('/auth/callback?code=abc&state=state-123').expect(302);
    expect(res.headers.location).toContain('error=session_lost');
  });
});
