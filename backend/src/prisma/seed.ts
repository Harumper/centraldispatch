// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * `npm run db:seed` — development only: seeds the dev administrator (devSeed.ts). Refused outside
 * NODE_ENV=development. Never prints the password (it is documented in docs/configuration.md).
 */
import prisma from '../config/database.js';
import { seedDevAdmin, DEV_ADMIN_EMAIL } from './devSeed.js';

async function main(): Promise<number> {
  try {
    const r = await seedDevAdmin();
    console.log(`[seed] dev administrator ${r.created ? 'created' : 'reset'}: ${DEV_ADMIN_EMAIL} — local sign-in, password in docs/configuration.md (development only)`);
    return 0;
  } catch (e) {
    console.error(`[seed] ${(e as Error).message}`);
    return 1;
  }
}

main().then((code) => prisma.$disconnect().then(() => process.exit(code)));
