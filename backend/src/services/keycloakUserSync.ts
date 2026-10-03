// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Map a Keycloak identity onto a CentralDispatch user, safely.
 *
 * Order of the checks (the first that applies wins):
 *  1. a user already linked to this Keycloak id (sub)      → normal sign-in;
 *  2. a user with the same email, never linked, and the IdP vouches for the email
 *     (email_verified === true)                             → LINK: keycloakId set, role /
 *     password / data preserved, audited;
 *  3. same email but unverified, or the account is already linked to ANOTHER
 *     Keycloak id                                           → REFUSE, audited, never rewrite;
 *  4. unknown email                                         → new user pending approval
 *     (the very first user of an empty install becomes admin, as before).
 * Linking on an unverified email would let anyone holding a Keycloak account with an
 * admin's address inherit that admin's row (account takeover).
 */
import type { User } from '@prisma/client';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { EMERGENCY_EMAIL } from '../config/emergencyAccount.js';

export interface KeycloakUserInfo {
  sub: string;
  email?: string;
  email_verified?: unknown;
  name?: string;
  preferred_username?: string;
  [key: string]: unknown;
}

export interface TokenInfo {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_at?: number;
  [key: string]: unknown;
}

/** Why a Keycloak sign-in was refused; also the `?error=` code of the login page. */
export type LinkRefusal = 'email_unverified' | 'account_conflict' | 'email_missing';

export interface SyncResult {
  user: User | null;
  keycloakRoles: string[];
  refused?: LinkRefusal;
}

/** Realm + client roles from the access token (decoded only, the token was validated by openid-client). */
export function rolesFromAccessToken(accessToken?: string): string[] {
  if (!accessToken) return [];
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64').toString());
    const roles: string[] = [...(payload.realm_access?.roles ?? [])];
    const clientId = process.env.KEYCLOAK_CLIENT_ID || '';
    if (clientId && payload.resource_access?.[clientId]?.roles) roles.push(...payload.resource_access[clientId].roles);
    return roles;
  } catch (e) {
    console.error('[Auth] Failed to decode token for roles:', (e as Error).message);
    return [];
  }
}

async function refuse(reason: LinkRefusal, ctx: { sub: string; email: string; ip: string; accountId?: string }, roles: string[]): Promise<SyncResult> {
  const detail: Record<LinkRefusal, string> = {
    email_unverified: 'the identity provider does not vouch for this email (email_verified is not true)',
    account_conflict: 'the account with this email is already linked to another Keycloak identity',
    email_missing: 'the identity carries no email',
  };
  await logAudit({
    action: AuditAction.LOGIN_FAILED, category: AuditCategory.AUTH, resourceType: 'KeycloakLink',
    resourceId: ctx.accountId ?? ctx.sub, resourceName: ctx.email || ctx.sub, userEmail: ctx.email || null, userIp: ctx.ip,
    message: `Keycloak sign-in refused: ${detail[reason]} (sub ${ctx.sub})`,
  });
  console.warn(`[Auth] Keycloak sign-in refused (${reason}) for ${ctx.email || ctx.sub}`);
  return { user: null, keycloakRoles: roles, refused: reason };
}

export async function syncUserFromKeycloak(userinfo: KeycloakUserInfo, tokenInfo: TokenInfo, clientIp: string): Promise<SyncResult> {
  try {
    const keycloakRoles = rolesFromAccessToken(tokenInfo?.access_token);
    // V-fix: lower-cased to match manually pre-approved rows whatever the case typed
    const email = String(userinfo.email ?? '').trim().toLowerCase();
    const sub = userinfo.sub;
    const displayName = (userinfo.name || userinfo.preferred_username) as string | undefined;
    const login = { keycloakRoles, lastLoginAt: new Date(), lastLoginIp: clientIp, loginCount: { increment: 1 } };
    const ctx = { sub, email, ip: clientIp };

    // 1. Already linked to this identity.
    const linked = await prisma.user.findUnique({ where: { keycloakId: sub } });
    if (linked) {
      const user = await prisma.user.update({ where: { id: linked.id }, data: { name: displayName || linked.name, ...login } });
      return { user, keycloakRoles };
    }
    if (!email) return refuse('email_missing', ctx, keycloakRoles);

    const sameEmail = await prisma.user.findUnique({ where: { email } });
    if (sameEmail) {
      // 3. Never rebind an account that belongs to another identity, never link on an unvouched email.
      // The break-glass account must stay reachable only through its own login, never through an IdP.
      if (sameEmail.keycloakId || sameEmail.email === EMERGENCY_EMAIL) return refuse('account_conflict', { ...ctx, accountId: sameEmail.id }, keycloakRoles);
      if (userinfo.email_verified !== true) return refuse('email_unverified', { ...ctx, accountId: sameEmail.id }, keycloakRoles);
      // 2. Link: only the Keycloak id and login tracking change; role, password, status, name stay.
      const user = await prisma.user.update({ where: { id: sameEmail.id }, data: { keycloakId: sub, name: sameEmail.name || displayName, ...login } });
      await logAudit({
        action: AuditAction.UPDATE, category: AuditCategory.AUTH, resourceType: 'KeycloakLink', resourceId: user.id, resourceName: user.email,
        userId: user.id, userEmail: user.email, userIp: clientIp,
        message: `Keycloak identity linked to the existing account (verified email, sub ${sub}); role ${user.role} kept${user.passwordHash ? ', local password kept' : ''}`,
      });
      console.log(`[Auth] Keycloak identity linked to existing account ${user.email}`);
      return { user, keycloakRoles };
    }

    // 4. Unknown email: new account, pending approval (first user of an empty install = admin).
    const isFirstUser = (await prisma.user.count()) === 0;
    const user = await prisma.user.create({
      data: {
        keycloakId: sub, email, name: displayName,
        role: isFirstUser ? 'ADMIN' : 'VIEWER', status: isFirstUser ? 'ACTIVE' : 'PENDING',
        keycloakRoles, useKeycloakRole: true, lastLoginAt: new Date(), lastLoginIp: clientIp, loginCount: 1,
      },
    });
    console.log(`[Auth] New user created: ${user.email} (role: ${user.role}, status: ${user.status}, first: ${isFirstUser})`);
    return { user, keycloakRoles };
  } catch (error) {
    console.error('[Auth] User sync error:', error);
    return { user: null, keycloakRoles: [] };
  }
}
