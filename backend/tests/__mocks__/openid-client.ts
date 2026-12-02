// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Test stub for the ESM-only `openid-client` package.
 *
 * `openid-client` ships as ESM only (package.json "type": "module") and jest
 * cannot load it under its current ESM/CJS interop, throwing
 * "Cannot use import statement outside a module" at import time. No test
 * exercises the real Keycloak/OIDC flow (it needs a live identity provider), so
 * we map this stub in via jest.config `moduleNameMapper`. Every runtime export
 * throws if actually called — surfacing, rather than silently faking, any test
 * that would need the real library.
 */
const notInTests = (name: string) => () => {
  throw new Error(`openid-client.${name} is stubbed in tests — no test should call the real OIDC flow`);
};

export const discovery = notInTests('discovery');
export const randomPKCECodeVerifier = notInTests('randomPKCECodeVerifier');
export const calculatePKCECodeChallenge = notInTests('calculatePKCECodeChallenge');
export const buildAuthorizationUrl = notInTests('buildAuthorizationUrl');
export const authorizationCodeGrant = notInTests('authorizationCodeGrant');
export const fetchUserInfo = notInTests('fetchUserInfo');
export const tokenRevocation = notInTests('tokenRevocation');
export const skipStateCheck = Symbol('skipStateCheck');
export const skipSubjectCheck = Symbol('skipSubjectCheck');
