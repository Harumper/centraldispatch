// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Keycloak Client Initialization and User Sync
 * Uses openid-client v6 functional API
 */
import * as client from 'openid-client';
import prisma from '../../config/database.js';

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

/**
 * Sync user from Keycloak to local database
 */
interface KeycloakUserInfo {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
  [key: string]: unknown;
}

interface TokenInfo {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_at?: number;
  [key: string]: unknown;
}

export async function syncUserFromKeycloak(userinfo: KeycloakUserInfo, tokenInfo: TokenInfo, clientIp: string) {
  try {
    let keycloakRoles: string[] = [];

    if (tokenInfo?.access_token) {
      try {
        const tokenPayload = JSON.parse(
          Buffer.from(tokenInfo.access_token.split('.')[1], 'base64').toString()
        );

        if (tokenPayload.realm_access?.roles) {
          keycloakRoles = [...tokenPayload.realm_access.roles];
        }

        const clientId = process.env.KEYCLOAK_CLIENT_ID || '';
        if (clientId && tokenPayload.resource_access?.[clientId]?.roles) {
          keycloakRoles = [...keycloakRoles, ...tokenPayload.resource_access[clientId].roles];
        }
      } catch (e) {
        console.error('[Auth] Failed to decode token for roles:', (e as Error).message);
      }
    }

    // V-fix: lower-cased to match manually pre-approved rows whatever the case typed
    const email = String(userinfo.email ?? '').trim().toLowerCase();
    const sub = userinfo.sub;
    const displayName = (userinfo.name || userinfo.preferred_username) as string | undefined;

    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: sub },
          { email }
        ]
      }
    });

    if (user) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          keycloakId: sub,
          name: displayName || user.name,
          keycloakRoles,
          lastLoginAt: new Date(),
          lastLoginIp: clientIp,
          loginCount: { increment: 1 }
        }
      });
      console.log(`[Auth] User updated: ${user.email} (role: ${user.role}, status: ${user.status})`);
    } else {
      const userCount = await prisma.user.count();
      const isFirstUser = userCount === 0;

      user = await prisma.user.create({
        data: {
          keycloakId: sub,
          email,
          name: displayName,
          role: isFirstUser ? 'ADMIN' : 'VIEWER',
          status: isFirstUser ? 'ACTIVE' : 'PENDING',
          keycloakRoles,
          useKeycloakRole: true,
          lastLoginAt: new Date(),
          lastLoginIp: clientIp,
          loginCount: 1
        }
      });
      console.log(`[Auth] New user created: ${user.email} (role: ${user.role}, status: ${user.status}, first: ${isFirstUser})`);
    }

    return { user, keycloakRoles };
  } catch (error) {
    console.error('[Auth] User sync error:', error);
    return { user: null, keycloakRoles: [] };
  }
}
