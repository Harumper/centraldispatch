/**
 * Keycloak Client Initialization and User Sync
 */
import { Issuer, Client, generators } from 'openid-client';
import prisma from '../../config/database.js';

let keycloakClient: Client | null = null;

// Get URLs from environment
const getServerHost = () => process.env.SERVER_HOST || 'localhost';
const getApiPort = () => process.env.API_PORT || '3000';
const getFrontendPort = () => process.env.FRONTEND_PORT || '23001';

export const getApiUrl = () => process.env.VITE_API_URL || `http://${getServerHost()}:${getApiPort()}`;
export const getFrontendUrl = () => process.env.FRONTEND_URL || `http://${getServerHost()}:${getFrontendPort()}`;

/**
 * Initialize Keycloak client (singleton)
 */
export async function getKeycloakClient() {
  if (keycloakClient) return keycloakClient;

  if (process.env.KEYCLOAK_ENABLED !== 'true') {
    return null;
  }

  try {
    const issuer = await Issuer.discover(
      `${process.env.KEYCLOAK_URL}/realms/${process.env.KEYCLOAK_REALM}`
    );

    keycloakClient = new issuer.Client({
      client_id: process.env.KEYCLOAK_CLIENT_ID || '',
      client_secret: process.env.KEYCLOAK_CLIENT_SECRET,
      redirect_uris: [`${getApiUrl()}/api/auth/callback`],
      response_types: ['code']
    });

    return keycloakClient;
  } catch (error) {
    console.error('Failed to initialize Keycloak:', error);
    return null;
  }
}

/**
 * Sync user from Keycloak to local database
 * Creates user if not exists, updates login info
 */
interface KeycloakUserInfo {
  sub: string;
  email?: string;
  name?: string;
  preferred_username?: string;
  [key: string]: unknown;
}

interface KeycloakTokenSet {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_at?: number;
  [key: string]: unknown;
}

export async function syncUserFromKeycloak(userinfo: KeycloakUserInfo, tokenSet: KeycloakTokenSet, clientIp: string) {
  try {
    let keycloakRoles: string[] = [];

    if (tokenSet?.access_token) {
      try {
        const tokenPayload = JSON.parse(
          Buffer.from(tokenSet.access_token.split('.')[1], 'base64').toString()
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

    const email = userinfo.email as string;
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

export { generators };
