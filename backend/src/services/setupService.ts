// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * First-run setup: detect an empty installation, guard the creation of the first
 * administrator with an INSTALL TOKEN printed to the container logs (Grafana/Jenkins
 * style), create that admin exactly once, and record the end of the wizard.
 *
 * Why a token: without it, the first browser to reach a freshly deployed UI would become
 * administrator. Reading the token requires access to the server's logs, i.e. being the
 * operator who deployed it.
 *
 * The token lives in memory only: it is generated at boot while setup is needed, consumed
 * by the successful admin creation, and a restart simply prints a new one.
 */

import crypto from 'crypto';
import prisma from '../config/database.js';
import { getSettings, refreshSettings } from './appSettingsService.js';
import { EMERGENCY_EMAIL } from '../config/emergencyAccount.js';
import { hashPassword, passwordRejection } from '../utils/password.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';

export type SetupFailure = 'INVALID_TOKEN' | 'WEAK_PASSWORD' | 'ADMIN_EXISTS' | 'EMAIL_TAKEN';
export type SetupResult =
  | { ok: true; user: { id: string; email: string; name: string | null } }
  | { ok: false; code: SetupFailure; message?: string };

/** `User.createdBy` of the first admin created by the wizard (tells a mid-wizard install from a pre-wizard one). */
export const SETUP_CREATOR = 'setup';

/** Postgres advisory lock key serializing first-admin creation across concurrent requests. */
const FIRST_ADMIN_LOCK = 72_001_001;

let tokenHash: Buffer | null = null;

const sha256 = (value: string): Buffer => crypto.createHash('sha256').update(value).digest();

/** True while the installation has no active human account and the wizard was never completed. */
export async function needsSetup(): Promise<boolean> {
  const active = await prisma.user.count({ where: { status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } } });
  if (active > 0) return false;
  const settings = await getSettings();
  return !settings.setupCompletedAt;
}

/** The wizard was finished (or the install predates it). Distinct from needsSetup: an admin can exist mid-wizard. */
export async function isSetupCompleted(): Promise<boolean> {
  return !!(await getSettings()).setupCompletedAt;
}

/**
 * Boot hook protecting installs that predate the wizard: active users exist, none was
 * created by the setup, and setupCompletedAt is null → stamp it once, so their admins are
 * never sent into /setup. A fresh install mid-wizard is recognised by its setup-created
 * admin and left alone. Known limit: a fresh Keycloak-only install restarted before the
 * wizard ends gets stamped too (its admin finishes from Settings).
 */
export async function stampExistingInstall(log: (line: string) => void = console.log): Promise<boolean> {
  if (await isSetupCompleted()) return false;
  const active = await prisma.user.count({ where: { status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } } });
  if (active === 0) return false;
  const fromSetup = await prisma.user.count({ where: { createdBy: SETUP_CREATOR } });
  if (fromSetup > 0) return false;
  const now = new Date();
  await prisma.appSettings.upsert({ where: { id: 'default' }, update: { setupCompletedAt: now }, create: { id: 'default', setupCompletedAt: now } });
  await refreshSettings();
  log(`[setup] Existing installation (${active} active user(s), none created by the setup wizard): first-run setup marked complete.`);
  return true;
}

/** Generate (or regenerate) the install token; returns the plaintext exactly once, for the logs. */
export function issueInstallToken(): string {
  const token = crypto.randomBytes(24).toString('base64url');
  tokenHash = sha256(token);
  return token;
}

export function hasInstallToken(): boolean {
  return tokenHash !== null;
}

export function verifyInstallToken(candidate: string): boolean {
  if (!tokenHash || typeof candidate !== 'string' || candidate.length === 0) return false;
  return crypto.timingSafeEqual(tokenHash, sha256(candidate));
}

export function clearInstallToken(): void {
  tokenHash = null;
}

/** Boot hook: print the token while setup is needed — it guards BOTH first-admin paths (local and SSO). */
export async function announceInstallToken(log: (line: string) => void = console.log): Promise<void> {
  try {
    if (!(await needsSetup())) return;
    const token = issueInstallToken();
    log([
      '',
      '╔══════════════════════════════════════════════════════════════════════╗',
      '║  FIRST-RUN SETUP — no administrator exists yet.                      ║',
      '║  Open the UI and create (or, after a Keycloak sign-in, claim) the    ║',
      '║  first administrator with this token:                                ║',
      `║    ${token.padEnd(66)}║`,
      '║  Single use. A restart prints a new one until an admin is created.   ║',
      '╚══════════════════════════════════════════════════════════════════════╝',
      '',
    ].join('\n'));
  } catch (error) {
    console.error('[setup] Could not evaluate first-run state:', (error as Error).message);
  }
}

export interface FirstAdminInput { email: string; name: string; password: string; token: string }

/**
 * Create the first administrator: token checked first (no oracle on anything else),
 * password strength, then a serialized transaction that refuses when an active admin
 * already exists. The token is consumed on success.
 */
export async function createFirstAdmin(input: FirstAdminInput, ip?: string): Promise<SetupResult> {
  if (!verifyInstallToken(input.token)) {
    await logAudit({ action: AuditAction.LOGIN_FAILED, category: AuditCategory.AUTH, resourceType: 'Setup', resourceId: 'first-admin',
      userEmail: input.email.trim().toLowerCase(), userIp: ip ?? null, message: 'First-admin creation refused: invalid install token' });
    return { ok: false, code: 'INVALID_TOKEN' };
  }
  const rejection = passwordRejection(input.password);
  if (rejection) return { ok: false, code: 'WEAK_PASSWORD', message: rejection };

  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${FIRST_ADMIN_LOCK})`;
    const admins = await tx.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } } });
    if (admins > 0) return { ok: false as const, code: 'ADMIN_EXISTS' as const };
    if (await tx.user.findUnique({ where: { email } })) return { ok: false as const, code: 'EMAIL_TAKEN' as const };
    const user = await tx.user.create({
      data: {
        email, name, role: 'ADMIN', status: 'ACTIVE', useKeycloakRole: false,
        passwordHash: hashPassword(input.password), passwordChangedAt: new Date(), createdBy: SETUP_CREATOR,
        lastLoginAt: new Date(), lastLoginIp: ip ?? null, loginCount: 1,
      },
    });
    return { ok: true as const, user: { id: user.id, email: user.email, name: user.name } };
  });
  if (!outcome.ok) return outcome;

  clearInstallToken();
  await logAudit({ action: AuditAction.CREATE, category: AuditCategory.AUTH, resourceType: 'Setup', resourceId: outcome.user.id, resourceName: outcome.user.email,
    userId: outcome.user.id, userEmail: outcome.user.email, userIp: ip ?? null, message: 'First administrator created with the install token' });
  console.log(`[setup] First administrator created: ${outcome.user.email}`);
  return outcome;
}

/** A signed-in Keycloak account still pending while setup is needed: it may claim admin with the token. */
export async function claimableAccount(dbUserId: string | undefined): Promise<{ id: string; email: string } | null> {
  if (!dbUserId || !(await needsSetup())) return null;
  const u = await prisma.user.findUnique({ where: { id: dbUserId } });
  if (!u || u.status !== 'PENDING' || !u.keycloakId || u.email === EMERGENCY_EMAIL) return null;
  return { id: u.id, email: u.email };
}

export type ClaimFailure = 'INVALID_TOKEN' | 'NOT_CLAIMABLE' | 'ADMIN_EXISTS';

/**
 * Promote the signed-in pending Keycloak account to the first administrator: token first,
 * then a transaction serialized with createFirstAdmin (same advisory lock) that refuses when
 * an active admin exists. The role is managed in the database (useKeycloakRole=false) so a
 * realm role can never silently demote the only admin. Token consumed on success.
 */
export async function claimAdminWithToken(dbUserId: string, token: string, ip?: string): Promise<{ ok: true; user: { id: string; email: string } } | { ok: false; code: ClaimFailure }> {
  if (!verifyInstallToken(token)) {
    await logAudit({ action: AuditAction.LOGIN_FAILED, category: AuditCategory.AUTH, resourceType: 'Setup', resourceId: dbUserId,
      userId: dbUserId, userIp: ip ?? null, message: 'First-admin claim refused: invalid install token' });
    return { ok: false, code: 'INVALID_TOKEN' };
  }
  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${FIRST_ADMIN_LOCK})`;
    const admins = await tx.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', email: { not: EMERGENCY_EMAIL } } });
    if (admins > 0) return { ok: false as const, code: 'ADMIN_EXISTS' as const };
    const u = await tx.user.findUnique({ where: { id: dbUserId } });
    if (!u || u.status !== 'PENDING' || !u.keycloakId || u.email === EMERGENCY_EMAIL) return { ok: false as const, code: 'NOT_CLAIMABLE' as const };
    const user = await tx.user.update({ where: { id: u.id }, data: { role: 'ADMIN', status: 'ACTIVE', useKeycloakRole: false, createdBy: SETUP_CREATOR } });
    return { ok: true as const, user: { id: user.id, email: user.email } };
  });
  if (!outcome.ok) return outcome;
  clearInstallToken();
  await logAudit({ action: AuditAction.CREATE, category: AuditCategory.AUTH, resourceType: 'Setup', resourceId: outcome.user.id, resourceName: outcome.user.email,
    userId: outcome.user.id, userEmail: outcome.user.email, userIp: ip ?? null, message: 'First administrator claimed through Keycloak with the install token' });
  console.log(`[setup] First administrator claimed via Keycloak: ${outcome.user.email}`);
  return outcome;
}

export async function completeSetup(actor: { id: string; email: string; ip?: string }): Promise<Date> {
  const now = new Date();
  await prisma.appSettings.upsert({ where: { id: 'default' }, update: { setupCompletedAt: now }, create: { id: 'default', setupCompletedAt: now } });
  await refreshSettings();
  await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.SYSTEM, resourceType: 'Setup', resourceId: 'default', resourceName: 'First-run setup',
    userId: actor.id, userEmail: actor.email, userIp: actor.ip ?? null, message: 'First-run setup completed' });
  return now;
}
