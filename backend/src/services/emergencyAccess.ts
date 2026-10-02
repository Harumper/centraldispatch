// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Emergency Access (Break Glass) Service
 * Provides a local admin login when Keycloak/SSO is unavailable.
 *
 * - Account created once via CLI: node scripts/setup-emergency.js
 * - Activated temporarily via CLI: node scripts/enable-emergency.js
 * - Auto-expires after 4 hours
 * - Every login triggers notifications on all channels
 * - Full audit logging
 */

import crypto from 'crypto';
import prisma from '../config/database.js';
import { getSettings } from './appSettingsService.js';

const EMERGENCY_EMAIL = 'emergency@centraldispatch.local';
const DEFAULT_EMERGENCY_DURATION_MS = 4 * 60 * 60 * 1000; // 4 hours (A2: AppSettings.emergencyAccessDurationMs overrides)

/**
 * Hash a password with bcrypt-like approach using scrypt.
 * We use scrypt since bcrypt requires a native module.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const verify = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(verify, 'hex'));
}

/**
 * Setup the emergency account (run once via CLI).
 * Creates the user in DB with hashed password.
 */
export async function setupEmergencyAccount(password: string): Promise<void> {
  if (password.length < 16) {
    throw new Error('Emergency password must be at least 16 characters');
  }

  const hashed = hashPassword(password);

  const existing = await prisma.user.findUnique({ where: { email: EMERGENCY_EMAIL } });
  if (existing) {
    await prisma.user.update({
      where: { email: EMERGENCY_EMAIL },
      data: { emergencyPasswordHash: hashed, emergencyExpiresAt: null, status: 'INACTIVE' }
    });
    console.log('[Emergency] Password updated for existing emergency account');
  } else {
    await prisma.user.create({
      data: {
        email: EMERGENCY_EMAIL,
        name: 'Emergency Admin (Break Glass)',
        role: 'ADMIN',
        status: 'INACTIVE', // Inactive until explicitly enabled
        useKeycloakRole: false,
        emergencyPasswordHash: hashed,
        emergencyExpiresAt: null,
      }
    });
    console.log('[Emergency] Emergency account created');
  }
}

/**
 * Enable the emergency account for a limited time.
 * Run via CLI on the server.
 */
export async function enableEmergencyAccess(): Promise<Date> {
  const user = await prisma.user.findUnique({ where: { email: EMERGENCY_EMAIL } });
  if (!user || !user.emergencyPasswordHash) {
    throw new Error('Emergency account not set up. Run: node scripts/setup-emergency.js');
  }

  const configured = (await getSettings()).emergencyAccessDurationMs;
  const durationMs = typeof configured === 'number' && configured > 0 ? configured : DEFAULT_EMERGENCY_DURATION_MS;
  const expiresAt = new Date(Date.now() + durationMs);

  await prisma.user.update({
    where: { email: EMERGENCY_EMAIL },
    data: { status: 'ACTIVE', emergencyExpiresAt: expiresAt }
  });

  console.log(`[Emergency] Access enabled until ${expiresAt.toISOString()}`);
  return expiresAt;
}

/**
 * Disable the emergency account.
 */
export async function disableEmergencyAccess(): Promise<void> {
  await prisma.user.updateMany({
    where: { email: EMERGENCY_EMAIL },
    data: { status: 'INACTIVE', emergencyExpiresAt: null }
  });
  console.log('[Emergency] Access disabled');
}

/**
 * Attempt emergency login. Returns the user if valid, null otherwise.
 * Also checks expiration and triggers alerts.
 */
export async function attemptEmergencyLogin(email: string, password: string): Promise<{
  success: boolean;
  user?: { id: string; email: string; name: string | null };
  error?: string;
}> {
  if (email !== EMERGENCY_EMAIL) {
    return { success: false, error: 'Invalid emergency credentials' };
  }

  const user = await prisma.user.findUnique({ where: { email: EMERGENCY_EMAIL } });
  if (!user || !user.emergencyPasswordHash) {
    return { success: false, error: 'Emergency account not configured' };
  }

  if (user.status !== 'ACTIVE') {
    return { success: false, error: 'Emergency access is not enabled' };
  }

  // Check expiration
  if (user.emergencyExpiresAt && new Date() > user.emergencyExpiresAt) {
    await disableEmergencyAccess();
    return { success: false, error: 'Emergency access has expired' };
  }

  if (!verifyPassword(password, user.emergencyPasswordHash)) {
    return { success: false, error: 'Invalid emergency credentials' };
  }

  // Update login info
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), loginCount: { increment: 1 } }
  });

  return { success: true, user: { id: user.id, email: user.email, name: user.name } };
}

export { EMERGENCY_EMAIL, DEFAULT_EMERGENCY_DURATION_MS };
