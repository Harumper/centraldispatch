// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * K2 — Keycloak diagnostic: one clear { status, detail } per point, against a SIMULATED
 * Keycloak. Variables (https, trailing slash, /realms, secret presence only), reachability
 * (translated network errors), realm discovery (modern AND legacy /auth/realms/ forms,
 * issuer match), client_credentials probe (invalid_client vs unauthorized_client vs
 * success, Keycloak's error_description surfaced), exact redirect URI + its source (the
 * inherited VITE_API_URL trap), email_verified reminder. The secret NEVER leaves.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (req: express.Request, res: express.Response, next: express.NextFunction) =>
    (perm === 'settings:write' && req.headers['x-admin'] === '1') ? next() : res.status(403).json({ error: 'forbidden' }),
}));

const { diagnoseKeycloak } = await import('../src/services/keycloakDiagnostic.js');
const diagnoseRoutes = (await import('../src/routes/auth/diagnose.js')).default;
const app = express(); app.use('/auth', diagnoseRoutes);

const SECRET = 'sup3r-s3cret-value';
const ENV = {
  KEYCLOAK_ENABLED: 'true', KEYCLOAK_URL: 'https://kc.example', KEYCLOAK_REALM: 'corp',
  KEYCLOAK_CLIENT_ID: 'centraldispatch', KEYCLOAK_CLIENT_SECRET: SECRET, FRONTEND_URL: 'https://cd.example',
};
const resp = (status: number, json: unknown = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => json }) as Response;
/** Simulated Keycloak: route by URL; a function result may throw to simulate network errors. */
const fakeFetch = (routes: Record<string, () => Response>) => (async (url: string | URL | Request) => {
  const u = String(url);
  // Most-specific prefix wins (the bare root would otherwise swallow every URL).
  for (const [prefix, handler] of Object.entries(routes).sort((a, b) => b[0].length - a[0].length)) if (u.startsWith(prefix)) return handler();
  return resp(404);
}) as typeof fetch;
const netErr = (code: string, message = code) => () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code, message } }); };
const healthy = {
  'https://kc.example/realms/corp/.well-known': () => resp(200, { issuer: 'https://kc.example/realms/corp', token_endpoint: 'https://kc.example/realms/corp/protocol/openid-connect/token' }),
  'https://kc.example/realms/corp/protocol/openid-connect/token': () => resp(400, { error: 'unauthorized_client', error_description: 'Client not enabled to retrieve service account' }),
  'https://kc.example/': () => resp(302),
};
const get = (checks: Array<{ id: string }>, id: string) => checks.find((c) => c.id === id) as { id: string; status: string; detail: string; value?: string; source?: string };

describe('variables', () => {
  it('well-formed → ok; the secret is reported by PRESENCE only', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch(healthy) });
    expect(get(checks, 'variables')).toMatchObject({ status: 'ok' });
    expect(JSON.stringify(checks)).not.toContain(SECRET);
  });
  it('trailing slash, /realms in the URL, http → one warning naming each trap', async () => {
    const { checks } = await diagnoseKeycloak({ env: { ...ENV, KEYCLOAK_URL: 'http://kc.example/realms/' }, fetchFn: fakeFetch({}) });
    const v = get(checks, 'variables');
    expect(v.status).toBe('warning');
    expect(v.detail).toMatch(/not https/); expect(v.detail).toMatch(/ends with a slash/); expect(v.detail).toMatch(/already contains \/realms/);
  });
  it('missing realm + secret → fail naming them, nothing else tested', async () => {
    const { checks } = await diagnoseKeycloak({ env: { ...ENV, KEYCLOAK_REALM: '', KEYCLOAK_CLIENT_SECRET: '' }, fetchFn: fakeFetch(healthy) });
    expect(get(checks, 'variables').detail).toMatch(/missing: KEYCLOAK_REALM, KEYCLOAK_CLIENT_SECRET/);
    expect(get(checks, 'client')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/not tested/) });
  });
});

describe('reachability — translated network errors', () => {
  it.each([
    ['ENOTFOUND', /hostname not found \(DNS\)/], ['ECONNREFUSED', /connection refused/],
    ['DEPTH_ZERO_SELF_SIGNED_CERT', /TLS certificate rejected/],
  ])('%s → readable message', async (code, re) => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ 'https://kc.example/': netErr(code, 'self-signed certificate') }) });
    expect(get(checks, 'reachable')).toMatchObject({ status: 'fail', detail: expect.stringMatching(re) });
    expect(get(checks, 'realm').detail).toMatch(/not tested/);
  });
  it('timeout → says so with the cap', async () => {
    const hang = () => { throw Object.assign(new Error('aborted'), { name: 'TimeoutError' }); };
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ 'https://kc.example/': hang }) });
    expect(get(checks, 'reachable').detail).toMatch(/within 5 s \(timeout\)/);
  });
});

describe('realm discovery', () => {
  it('modern form 200 + matching issuer → ok', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch(healthy) });
    expect(get(checks, 'realm')).toMatchObject({ status: 'ok', detail: expect.stringMatching(/realm "corp" found/) });
  });
  it('modern 404 but legacy /auth/realms/ answers → warning telling to point KEYCLOAK_URL at /auth', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ ...healthy,
      'https://kc.example/realms/corp/.well-known': () => resp(404),
      'https://kc.example/auth/realms/corp/.well-known': () => resp(200, { issuer: 'https://kc.example/auth/realms/corp' }),
    }) });
    expect(get(checks, 'realm')).toMatchObject({ status: 'warning', detail: expect.stringMatching(/legacy \/auth\/realms\/.*https:\/\/kc.example\/auth/) });
  });
  it('issuer behind a proxy differs → warning naming both; both forms 404 → fail suggesting REALM/URL', async () => {
    const proxied = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ ...healthy,
      'https://kc.example/realms/corp/.well-known': () => resp(200, { issuer: 'https://sso.public.example/realms/corp' }) }) });
    expect(get(proxied.checks, 'realm')).toMatchObject({ status: 'warning', detail: expect.stringMatching(/issuer is https:\/\/sso.public.example/) });
    const gone = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ 'https://kc.example/realms/corp/.well-known': () => resp(404), 'https://kc.example/auth/realms/corp/.well-known': () => resp(404), 'https://kc.example/': () => resp(200) }) });
    expect(get(gone.checks, 'realm')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/Check KEYCLOAK_REALM/) });
  });
});

describe('client + secret (client_credentials probe)', () => {
  it('unauthorized_client → OK (secret accepted, no service account — normal)', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch(healthy) });
    expect(get(checks, 'client')).toMatchObject({ status: 'ok', detail: expect.stringMatching(/accepted.*no service account/) });
  });
  it("invalid_client → fail, with Keycloak's error_description surfaced", async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ ...healthy,
      'https://kc.example/realms/corp/protocol/openid-connect/token': () => resp(401, { error: 'invalid_client', error_description: 'Invalid client or Invalid client credentials' }) }) });
    const c = get(checks, 'client');
    expect(c.status).toBe('fail');
    expect(c.detail).toMatch(/invalid_client/); expect(c.detail).toMatch(/Keycloak says: "Invalid client or Invalid client credentials"/);
    expect(JSON.stringify(checks)).not.toContain(SECRET);
  });
  it('HTTP 200 → ok with the service account noted', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch({ ...healthy,
      'https://kc.example/realms/corp/protocol/openid-connect/token': () => resp(200, { access_token: 'x' }) }) });
    expect(get(checks, 'client')).toMatchObject({ status: 'ok', detail: expect.stringMatching(/service account is enabled/) });
  });
});

describe('redirect URI + email_verified', () => {
  it('shows the EXACT value, its source, and puts the mismatch first', async () => {
    const { checks } = await diagnoseKeycloak({ env: ENV, fetchFn: fakeFetch(healthy) });
    const r = get(checks, 'redirectUri');
    expect(r).toMatchObject({ status: 'ok', value: 'https://cd.example/api/auth/callback', source: 'FRONTEND_URL' });
    expect(r.detail).toMatch(/most common Keycloak error/);
    expect(get(checks, 'emailVerified').detail).toMatch(/VERIFIED/);
  });
  it('a VITE_API_URL differing from the UI origin → warning naming the dev-inherited trap', async () => {
    const { checks } = await diagnoseKeycloak({ env: { ...ENV, VITE_API_URL: 'http://10.0.10.11:23000' }, fetchFn: fakeFetch(healthy) });
    const r = get(checks, 'redirectUri');
    expect(r).toMatchObject({ status: 'warning', value: 'http://10.0.10.11:23000/api/auth/callback', source: 'VITE_API_URL' });
    expect(r.detail).toMatch(/inherited from dev/);
  });
});

describe('POST /auth/keycloak/diagnose', () => {
  it('403 without settings:write; with it, returns the six checks', async () => {
    await request(app).post('/auth/keycloak/diagnose').expect(403);
    global.fetch = fakeFetch(healthy);
    Object.assign(process.env, ENV);
    const r = await request(app).post('/auth/keycloak/diagnose').set('x-admin', '1').expect(200);
    expect(r.body.checks.map((c: { id: string }) => c.id)).toEqual(['variables', 'reachable', 'realm', 'client', 'redirectUri', 'emailVerified']);
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
  });
  it('GET /auth/keycloak/config: 403 without settings:write; the guide values, never the secret', async () => {
    await request(app).get('/auth/keycloak/config').expect(403);
    Object.assign(process.env, ENV);
    delete process.env.VITE_API_URL; // the dev container carries one; the guide must derive from FRONTEND_URL here
    const r = await request(app).get('/auth/keycloak/config').set('x-admin', '1').expect(200);
    expect(r.body).toMatchObject({
      enabled: true, url: 'https://kc.example', realm: 'corp', clientId: 'centraldispatch', secretSet: true,
      redirectUri: 'https://cd.example/api/auth/callback', redirectUriSource: 'FRONTEND_URL', webOrigin: 'https://cd.example',
    });
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
  });
});
