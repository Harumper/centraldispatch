// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Part C — the seeded dev administrator, REAL database (CERTS_DB_URL; skipped otherwise): refused outside
 * NODE_ENV=development (nothing written); in development a real local account that signs in through the
 * REAL local login (attemptLocalLogin: scrypt, policy, lockout) — a wrong password still fails; idempotent.
 */
import { it, expect, beforeAll, afterAll } from '@jest/globals';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;

describeRealDb('part C — seeded dev administrator (real database)', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  let seed: typeof import('../src/prisma/devSeed.js');
  let previousSetup: Date | null = null;
  beforeAll(async () => {
    prisma = (await import('../src/config/database.js')).default;
    seed = await import('../src/prisma/devSeed.js');
    previousSetup = (await prisma.appSettings.findUnique({ where: { id: 'default' } }))?.setupCompletedAt ?? null;
    await prisma.user.deleteMany({ where: { email: seed.DEV_ADMIN_EMAIL } });
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { email: seed.DEV_ADMIN_EMAIL } });
    await prisma.appSettings.update({ where: { id: 'default' }, data: { setupCompletedAt: previousSetup } }).catch(() => {});
    await prisma.$disconnect();
  });

  it('refused outside NODE_ENV=development — nothing seeded', async () => {
    for (const NODE_ENV of ['production', 'test', undefined]) {
      await expect(seed.seedDevAdmin({ NODE_ENV })).rejects.toThrow(seed.DevSeedRefusedError);
    }
    expect(await prisma.user.count({ where: { email: seed.DEV_ADMIN_EMAIL } })).toBe(0);
  });

  it('development: an ACTIVE ADMIN that signs in through the real local login; a wrong password fails; idempotent', async () => {
    expect(await seed.seedDevAdmin({ NODE_ENV: 'development' })).toEqual({ email: seed.DEV_ADMIN_EMAIL, created: true });
    const { attemptLocalLogin } = await import('../src/services/localAuth.js');
    expect(await attemptLocalLogin(seed.DEV_ADMIN_EMAIL, seed.DEV_ADMIN_PASSWORD)).toMatchObject({ ok: true, user: { email: seed.DEV_ADMIN_EMAIL, role: 'ADMIN' } });
    expect((await attemptLocalLogin(seed.DEV_ADMIN_EMAIL, 'not-the-dev-password-at-all')).ok).toBe(false);
    expect(await seed.seedDevAdmin({ NODE_ENV: 'development' })).toEqual({ email: seed.DEV_ADMIN_EMAIL, created: false });
    expect((await prisma.appSettings.findUnique({ where: { id: 'default' } }))?.setupCompletedAt).not.toBeNull(); // the dev database starts past the wizard
  });
});
