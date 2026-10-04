// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keycloak Client Initialization and User Sync
 * Uses openid-client v6 functional API
 */
import * as client from 'openid-client';

let keycloakConfig: client.Configuration | null = null;

// A failed discovery is cached so the login page neither loops on discovery nor waits
// for an unreachable Keycloak on every visit; a success is cached for the process.
const DISCOVERY_TIMEOUT_MS = 3_000;
const DISCOVERY_FAILURE_TTL_MS = 60_000;
let discoveryFailedAt: number | null = null;
let pendingDiscovery: Promise<client.Configuration | null> | null = null;

interface DiscoveryOpts { now?: () => number; timeoutMs?: number }

// Get URLs from environment
const getServerHost = () => process.env.SERVER_HOST || 'localhost';
const getFrontendPort = () => process.env.FRONTEND_PORT || '23001';

export const getFrontendUrl = () => process.env.FRONTEND_URL || `http://${getServerHost()}:${getFrontendPort()}`;
// The API is served behind the UI's nginx at <frontend>/api (single entry point), so the
// OIDC callback lives on the UI origin. VITE_API_URL stays as an override for setups that
// still expose the API on its own origin (dev compose).
export const getApiUrl = () => process.env.VITE_API_URL || getFrontendUrl();

/**
 * Initialize Keycloak config (singleton). The discovery attempt is capped at 3 s and a
 * failure is cached 60 s; concurrent callers share one attempt. `now`/`timeoutMs` are
 * injectable for tests only.
 */
export async function getKeycloakConfig(opts: DiscoveryOpts = {}): Promise<client.Configuration | null> {
  const now = opts.now ?? Date.now;
  if (keycloakConfig) return keycloakConfig;

  if (process.env.KEYCLOAK_ENABLED !== 'true') {
    return null;
  }
  if (discoveryFailedAt !== null && now() - discoveryFailedAt < DISCOVERY_FAILURE_TTL_MS) {
    return null;
  }
  if (pendingDiscovery) return pendingDiscovery;

  pendingDiscovery = (async () => {
    const timeoutMs = opts.timeoutMs ?? DISCOVERY_TIMEOUT_MS;
    let timer: NodeJS.Timeout | undefined;
    try {
      const issuerUrl = new URL(
        `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}`
      );
      keycloakConfig = await Promise.race([
        client.discovery(
          issuerUrl,
          process.env.KEYCLOAK_CLIENT_ID || '',
          process.env.KEYCLOAK_CLIENT_SECRET,
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`discovery timed out after ${timeoutMs} ms`)), timeoutMs);
        }),
      ]);
      discoveryFailedAt = null;
      return keycloakConfig;
    } catch (error) {
      discoveryFailedAt = now();
      console.error('Failed to initialize Keycloak:', error);
      return null;
    } finally {
      clearTimeout(timer);
      pendingDiscovery = null;
    }
  })();
  return pendingDiscovery;
}

/**
 * Keycloak is REALLY usable: enabled AND the realm answers discovery. What the login page's
 * button follows — unlike the usable-admin guard (utils/adminUsable), which reads the FLAG
 * only, so a transient Keycloak outage never trips lockout warnings.
 */
export async function isKeycloakUsable(opts: DiscoveryOpts = {}): Promise<boolean> {
  return (await getKeycloakConfig(opts)) !== null;
}

/** OIDC `state`: anti-CSRF nonce, stored in the session at /login and verified at the callback. */
export function generateState(): string {
  return client.randomState();
}

/** PKCE code verifier (replaces generators.codeVerifier) */
export function generateCodeVerifier(): string {
  return client.randomPKCECodeVerifier();
}

/** PKCE code challenge (replaces generators.codeChallenge) */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  return client.calculatePKCECodeChallenge(verifier);
}

/** Build authorization URL */
export function buildAuthorizationUrl(
  config: client.Configuration,
  codeChallenge: string,
  state: string,
): URL {
  return client.buildAuthorizationUrl(config, {
    redirect_uri: `${getApiUrl()}/api/auth/callback`,
    scope: 'openid email profile',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  });
}

/** Exchange authorization code for tokens */
export async function handleCallback(
  config: client.Configuration,
  callbackUrl: URL,
  codeVerifier: string,
  expectedState: string,
): Promise<client.TokenEndpointResponse> {
  // The library compares the state returned by Keycloak to the one this session issued
  // at /login and throws on any mismatch (CSRF defense, alongside PKCE).
  return client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: codeVerifier,
    expectedState,
  });
}

/** Fetch user info from token */
export async function fetchUserInfo(
  config: client.Configuration,
  accessToken: string,
): Promise<client.UserInfoResponse> {
  return client.fetchUserInfo(config, accessToken, client.skipSubjectCheck);
}

/** Revoke a token */
export async function revokeToken(
  config: client.Configuration,
  token: string,
): Promise<void> {
  try {
    await client.tokenRevocation(config, token);
  } catch {
    // Ignore revocation errors
  }
}

// The Keycloak → user mapping (with the verified-email linking rules) lives in its own service.
export { syncUserFromKeycloak } from '../../services/keycloakUserSync.js';
