// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Part C — the seeded DEVELOPMENT administrator, replacing the former dev auto-login: a real local
 * account (scrypt hash, the password policy) that signs in through the real authentication — never a
 * session without a login. Fixed, documented credentials (docs/configuration.md); seeded ONLY when
 * NODE_ENV=development — anything else is refused. Idempotent: an existing account gets its password
 * and role back; the first-run wizard is marked done (a dev database starts usable).
 */
import prisma from '../config/database.js';
import { hashPassword, passwordRejection } from '../utils/password.js';

export const DEV_ADMIN_EMAIL = 'dev-admin@centraldispatch.local';
export const DEV_ADMIN_PASSWORD = 'CentralDispatch-dev-only-2026';
export const DEV_SEED_CREATOR = 'dev-seed';

export class DevSeedRefusedError extends Error {}

export async function seedDevAdmin(env: NodeJS.ProcessEnv = process.env): Promise<{ email: string; created: boolean }> {
  if (env.NODE_ENV !== 'development') throw new DevSeedRefusedError(`the dev administrator is seeded only with NODE_ENV=development (got ${env.NODE_ENV ?? 'unset'}) — nothing seeded`);
  const weak = passwordRejection(DEV_ADMIN_PASSWORD);
  if (weak) throw new Error(`the dev password breaks the policy: ${weak}`);
  const data = { role: 'ADMIN' as const, status: 'ACTIVE' as const, useKeycloakRole: false, passwordHash: hashPassword(DEV_ADMIN_PASSWORD), passwordChangedAt: new Date(), mustChangePassword: false };
  const existing = await prisma.user.findUnique({ where: { email: DEV_ADMIN_EMAIL }, select: { id: true } });
  if (existing) await prisma.user.update({ where: { id: existing.id }, data });
  else await prisma.user.create({ data: { email: DEV_ADMIN_EMAIL, name: 'Dev administrator', createdBy: DEV_SEED_CREATOR, ...data } });
  await prisma.appSettings.upsert({ where: { id: 'default' }, update: { setupCompletedAt: new Date() }, create: { id: 'default', setupCompletedAt: new Date() } });
  return { email: DEV_ADMIN_EMAIL, created: !existing };
}
