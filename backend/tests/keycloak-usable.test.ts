// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * K1 — the Keycloak button follows REAL usability, not the flag alone.
 * isKeycloakUsable = KEYCLOAK_ENABLED AND the realm answers OIDC discovery:
 *  - a failure is cached 60 s (no re-discovery on every login-page visit);
 *  - the attempt is capped (default 3 s) so an unreachable Keycloak never slows the page;
 *  - concurrent callers share one discovery; a success is cached for the process;
 *  - the usable-admin guard keeps reading the FLAG, so a transient outage never trips
 *    the anti-lockout warnings.
 */
import { describe, it, expect, jest } from '@jest/globals';

let behavior: 'ok' | 'fail' | 'hang' = 'fail';
let discoveryCalls = 0;
jest.unstable_mockModule('openid-client', () => ({
  discovery: () => {
    discoveryCalls++;
    if (behavior === 'fail') return Promise.reject(new Error('connect ECONNREFUSED'));
    if (behavior === 'hang') return new Promise(() => {});
    return Promise.resolve({ serverMetadata: () => ({ issuer: 'https://kc.example/realms/r' }) });
  },
  randomPKCECodeVerifier: () => 'v', calculatePKCECodeChallenge: async () => 'c',
  buildAuthorizationUrl: () => new URL('https://kc.example/auth'),
  authorizationCodeGrant: async () => ({}), fetchUserInfo: async () => ({}), tokenRevocation: async () => {},
  skipStateCheck: Symbol('state'), skipSubjectCheck: Symbol('subject'),
}));
jest.unstable_mockModule('../src/services/keycloakUserSync.js', () => ({ syncUserFromKeycloak: async () => null }));

process.env.KEYCLOAK_URL = 'https://kc.example';
process.env.KEYCLOAK_REALM = 'r';
process.env.KEYCLOAK_CLIENT_ID = 'centraldispatch';

const { isKeycloakUsable } = await import('../src/routes/auth/keycloak.js');
const { currentAuthFlags } = await import('../src/utils/adminUsable.js');

// Sequential by design: the module caches (failure TTL, then the success singleton) carry over.
describe('isKeycloakUsable', () => {
  it('flag off → false without any discovery', async () => {
    process.env.KEYCLOAK_ENABLED = 'false';
    expect(await isKeycloakUsable()).toBe(false);
    expect(discoveryCalls).toBe(0);
  });
  it('flag on + discovery failing → false, and the failure is cached 60 s (one single attempt)', async () => {
    process.env.KEYCLOAK_ENABLED = 'true'; behavior = 'fail';
    expect(await isKeycloakUsable()).toBe(false);
    expect(await isKeycloakUsable()).toBe(false); // within the TTL: served from cache
    expect(discoveryCalls).toBe(1);
  });
  it('after the 60 s TTL the discovery is retried', async () => {
    behavior = 'fail';
    expect(await isKeycloakUsable({ now: () => Date.now() + 61_000 })).toBe(false);
    expect(discoveryCalls).toBe(2);
  });
  it('an unreachable Keycloak is capped: the answer comes from the timeout, not from waiting', async () => {
    behavior = 'hang';
    const t0 = Date.now();
    expect(await isKeycloakUsable({ now: () => Date.now() + 200_000, timeoutMs: 50 })).toBe(false);
    expect(Date.now() - t0).toBeLessThan(1_500);
    expect(discoveryCalls).toBe(3);
  });
  it('concurrent callers share ONE discovery; a success is then cached for the process', async () => {
    behavior = 'ok';
    const now = () => Date.now() + 400_000;
    expect(await Promise.all([isKeycloakUsable({ now }), isKeycloakUsable({ now })])).toEqual([true, true]);
    expect(discoveryCalls).toBe(4); // one shared attempt, not two
    expect(await isKeycloakUsable()).toBe(true); // singleton: no further discovery
    expect(discoveryCalls).toBe(4);
  });
  it('the usable-admin guard reads the FLAG, never the momentary availability', async () => {
    const before = discoveryCalls;
    expect(currentAuthFlags().keycloak).toBe(true); // flag on → admin considered reachable via SSO
    process.env.KEYCLOAK_ENABLED = 'false';
    expect(currentAuthFlags().keycloak).toBe(false);
    process.env.KEYCLOAK_ENABLED = 'true';
    expect(discoveryCalls).toBe(before); // the guard triggered no discovery at all
  });
});
