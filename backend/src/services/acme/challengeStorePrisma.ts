// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — Prisma-backed ChallengeStore (live). Survives a process death so a
 * crashed run's OVH challenge records can be purged by exact id at the next run.
 */
import prisma from '../../config/database.js';
import type { ChallengeStore } from './challengeStore.js';

export function prismaChallengeStore(zone: string): ChallengeStore {
  return {
    async remember(value) {
      await prisma.acmeChallengeRecord
        .create({ data: { value, zone } })
        .catch(() => { /* already recorded (unique value) — fine */ });
    },
    async forget(value) {
      await prisma.acmeChallengeRecord.deleteMany({ where: { value } });
    },
    async list() {
      // B2 rows only: the certificate socle tracks its own (credentialId set) and purges them itself.
      const rows = await prisma.acmeChallengeRecord.findMany({ where: { zone, credentialId: null }, select: { value: true } });
      return rows.map((r: { value: string }) => r.value);
    },
  };
}
