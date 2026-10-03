// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lockout safety: who can actually sign in under the CURRENT auth flags.
 *
 * - hasLoginPath: the account has a way in right now (password + local auth on, Keycloak
 *   identity + Keycloak on, or a pre-approved row waiting for its first SSO sign-in).
 * - isUsableAdmin: ADMIN, ACTIVE, not the break-glass account, with a PROVEN way in
 *   (a pending pre-approval does not count: nobody has signed in with it yet).
 * The last-admin guards and the boot check count usable admins, so the instance can never
 * be left without an administrator able to sign in (the emergency account stays the
 * break-glass, outside this count).
 */
import prisma from '../config/database.js';
import { isLocalAuthEnabled } from '../config/secrets.js';
import { EMERGENCY_EMAIL } from '../config/emergencyAccount.js';

export interface AuthFlags { local: boolean; keycloak: boolean }
interface Credentials { email: string; passwordHash: string | null; keycloakId: string | null }
interface AdminCandidate extends Credentials { id: string; role: string; status: string }

export function currentAuthFlags(): AuthFlags {
  return { local: isLocalAuthEnabled(), keycloak: process.env.KEYCLOAK_ENABLED === 'true' };
}

export function hasLoginPath(u: Credentials, flags: AuthFlags = currentAuthFlags()): boolean {
  if (u.email === EMERGENCY_EMAIL) return false;
  if (u.passwordHash && flags.local) return true;
  if (u.keycloakId && flags.keycloak) return true;
  return !u.passwordHash && !u.keycloakId && flags.keycloak; // pre-approved, first SSO sign-in pending
}

export function isUsableAdmin(u: Omit<AdminCandidate, 'id'>, flags: AuthFlags = currentAuthFlags()): boolean {
  if (u.role !== 'ADMIN' || u.status !== 'ACTIVE' || u.email === EMERGENCY_EMAIL) return false;
  return (!!u.passwordHash && flags.local) || (!!u.keycloakId && flags.keycloak);
}

async function usableAdmins(flags: AuthFlags): Promise<AdminCandidate[]> {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } },
    select: { id: true, email: true, role: true, status: true, passwordHash: true, keycloakId: true },
  });
  return admins.filter((a) => isUsableAdmin(a, flags));
}

/**
 * Would this change (new role/status, or deletion) leave no usable admin? Only a change that
 * takes a usable admin out of the count can trip it; anything else is always allowed.
 */
export async function removesLastUsableAdmin(target: AdminCandidate, change: { role?: string; status?: string } | 'delete'): Promise<boolean> {
  const flags = currentAuthFlags();
  if (!isUsableAdmin(target, flags)) return false;
  if (change !== 'delete' && isUsableAdmin({ ...target, ...change }, flags)) return false;
  return (await usableAdmins(flags)).every((a) => a.id === target.id);
}

/** At least one admin can sign in under the current flags (setup completion guard). */
export async function hasUsableAdmin(): Promise<boolean> {
  return (await usableAdmins(currentAuthFlags())).length > 0;
}

/** Boot check: warn (never block) when no admin can sign in, or when flags lock users out. */
export async function warnAboutLockout(log: (line: string) => void = console.warn): Promise<void> {
  const flags = currentAuthFlags();
  const users = await prisma.user.findMany({
    where: { status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } },
    select: { id: true, email: true, role: true, status: true, passwordHash: true, keycloakId: true },
  });
  if (users.length === 0) return; // empty install: the first-run setup covers it
  const enabled = `LOCAL_AUTH_ENABLED=${flags.local}, KEYCLOAK_ENABLED=${flags.keycloak}`;
  if (!users.some((u) => isUsableAdmin(u, flags))) {
    log(`[lockout] No administrator can sign in with the current flags (${enabled}). Enable the matching login method `
      + 'and restart, or use the emergency account: docker exec -it traefik-manager-api node scripts/enable-emergency.js');
  }
  const lockedOut = users.filter((u) => !hasLoginPath(u, flags));
  if (lockedOut.length > 0) {
    const admins = lockedOut.filter((u) => u.role === 'ADMIN').length;
    log(`[lockout] ${lockedOut.length} active account(s) cannot sign in with the current flags (${enabled}), ${admins} of them admin(s). See Users.`);
  }
}
