// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keycloak Client Initialization and User Sync
 * Uses openid-client v6 functional API
 */
import * as client from 'openid-client';

let keycloakConfig: client.Configuration | null = null;

// Get URLs from environment
const getServerHost = () => process.env.SERVER_HOST || 'localhost';
const getFrontendPort = () => process.env.FRONTEND_PORT || '23001';

export const getFrontendUrl = () => process.env.FRONTEND_URL || `http://${getServerHost()}:${getFrontendPort()}`;
// The API is served behind the UI's nginx at <frontend>/api (single entry point), so the
// OIDC callback lives on the UI origin. VITE_API_URL stays as an override for setups that
// still expose the API on its own origin (dev compose).
export const getApiUrl = () => process.env.VITE_API_URL || getFrontendUrl();

/**
 * Initialize Keycloak config (singleton)
 */
export async function getKeycloakConfig(): Promise<client.Configuration | null> {
  if (keycloakConfig) return keycloakConfig;

  if (process.env.KEYCLOAK_ENABLED !== 'true') {
    return null;
  }

  try {
    const issuerUrl = new URL(
      `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}`
    );
    keycloakConfig = await client.discovery(
      issuerUrl,
      process.env.KEYCLOAK_CLIENT_ID || '',
      process.env.KEYCLOAK_CLIENT_SECRET,
    );
    return keycloakConfig;
  } catch (error) {
    console.error('Failed to initialize Keycloak:', error);
    return null;
  }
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
): URL {
  return client.buildAuthorizationUrl(config, {
    redirect_uri: `${getApiUrl()}/api/auth/callback`,
    scope: 'openid email profile',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
}

/** Exchange authorization code for tokens */
export async function handleCallback(
  config: client.Configuration,
  callbackUrl: URL,
  codeVerifier: string,
): Promise<client.TokenEndpointResponse> {
  return client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: codeVerifier,
    expectedState: client.skipStateCheck,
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
