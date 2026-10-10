// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — HTTP-01 key authorizations, in the database (any API process can answer,
 * and a restart mid-order loses nothing). Short-lived: 15 min, purged on use and when expired.
 * Served by routes/acmeChallenge.ts on /.well-known/acme-challenge/<token>; the Master's :80
 * router that forwards that path to CD is lot 2.
 */
import prisma from '../../config/database.js';
import type { Http01Port } from './issuer.js';

export const HTTP01_TTL_MS = 15 * 60_000;
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;

export function prismaHttp01Port(now: () => Date = () => new Date()): Http01Port {
  return {
    async put(token, keyAuthorization) {
      if (!TOKEN_PATTERN.test(token)) throw new Error('invalid ACME token');
      const expiresAt = new Date(now().getTime() + HTTP01_TTL_MS);
      await prisma.acmeHttpChallenge.upsert({ where: { token }, create: { token, keyAuthorization, expiresAt }, update: { keyAuthorization, expiresAt } });
    },
    async remove(token) {
      await prisma.acmeHttpChallenge.deleteMany({ where: { OR: [{ token }, { expiresAt: { lt: now() } }] } });
    },
  };
}

/** The key authorization to answer for `token`, or null (unknown, malformed or expired). */
export async function answerFor(token: string, now: Date = new Date()): Promise<string | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const row = await prisma.acmeHttpChallenge.findUnique({ where: { token } });
  return row && row.expiresAt > now ? row.keyAuthorization : null;
}
