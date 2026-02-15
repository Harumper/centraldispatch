/**
 * Keycloak Client Initialization and User Sync
 */
import { Issuer, generators } from 'openid-client';
import prisma from '../../config/database.js';

let keycloakClient = null;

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
      client_id: process.env.KEYCLOAK_CLIENT_ID,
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
export async function syncUserFromKeycloak(userinfo, tokenSet, clientIp) {
  try {
    let keycloakRoles = [];

    if (tokenSet?.access_token) {
      try {
        const tokenPayload = JSON.parse(
          Buffer.from(tokenSet.access_token.split('.')[1], 'base64').toString()
        );

        if (tokenPayload.realm_access?.roles) {
          keycloakRoles = [...tokenPayload.realm_access.roles];
        }

        const clientId = process.env.KEYCLOAK_CLIENT_ID;
        if (tokenPayload.resource_access?.[clientId]?.roles) {
          keycloakRoles = [...keycloakRoles, ...tokenPayload.resource_access[clientId].roles];
        }
      } catch (e) {
        console.error('[Auth] Failed to decode token for roles:', e.message);
      }
    }

    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { keycloakId: userinfo.sub },
          { email: userinfo.email }
        ]
      }
    });

    if (user) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          keycloakId: userinfo.sub,
          name: userinfo.name || userinfo.preferred_username || user.name,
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
          keycloakId: userinfo.sub,
          email: userinfo.email,
          name: userinfo.name || userinfo.preferred_username,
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
