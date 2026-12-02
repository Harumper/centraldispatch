// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C5 — the real-database suites (CERTS_DB_URL / DELEGATION_DB_URL, often the SAME throwaway
 * database) never run at the same time: each holds one PostgreSQL advisory lock for its whole life —
 * acquired before its own setup, released after its own cleanup. Mocked suites keep running in parallel.
 *
 * Why every one of them, not only those that change AppSettings (lot C4): the flake of certs-master-db,
 * captured in C5, came from a TABLE, not the settings row — cert-inventory-db's CENTRAL rows (a fake
 * key) were served by certs-master-db's global `servedRows` (materializeCertFiles → decrypt →
 * « Invalid encrypted text format »). Any suite may read a global set another suite writes; serialising
 * them all closes the class, and tests/real-db-isolation.test.ts makes every new one use this.
 *
 * Lot C6 — with REQUIRE_REAL_DB=1 (the CI test jobs) a suite whose URL is missing is never skipped in
 * silence: it FAILS, naming the variable. A green pipeline therefore means these suites ran.
 * And the suite really talks to ITS database: DATABASE_URL is set to it, and once the lock is held the
 * Prisma client is checked to be connected there (`current_database()`) — a suite whose module graph
 * imported config/database.ts BEFORE (the client is built at import) would otherwise write elsewhere:
 * found by C6 in agent-c3-fiab, which wrote to the DEV database locally and failed against CI's dummy.
 */
import pg from 'pg';
import { describe, it, beforeAll, afterAll, jest } from '@jest/globals';

const SHARED_DB_LOCK = 4_242_001;
/** A suite may wait for every other real-database suite to finish first. */
export const LOCK_WAIT_MS = 15 * 60_000;
/**
 * Lot C6 (CI) — per test: these suites import large module graphs on demand and talk to a real
 * database; on a shared 2-vCPU runner with a COLD transform cache, certs-master-db's CLI test took > 5 s
 * (3.9 s cold vs 1.8 s warm, here) — the Jest default. A real hang still fails, at this bound.
 */
export const REAL_DB_TEST_TIMEOUT_MS = 60_000;

/** Waits for the lock (the other real-database suites finish first); returns its release. */
export async function lockSharedDb(url: string): Promise<() => Promise<void>> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('SELECT pg_advisory_lock($1)', [SHARED_DB_LOCK]);
  return async () => {
    await client.query('SELECT pg_advisory_unlock($1)', [SHARED_DB_LOCK]).catch(() => {});
    await client.end().catch(() => {});
  };
}

/**
 * A real-database suite: skipped without its URL; otherwise the lock is taken BEFORE the body's own
 * beforeAll hooks and released AFTER its afterAll hooks (Jest runs both in declaration order).
 */
export function describeRealDb(name: string, url: string | undefined, body: () => void): void {
  if (!url && process.env.REQUIRE_REAL_DB === '1') {
    describe(name, () => {
      it('needs its real database (REQUIRE_REAL_DB=1: never skipped in silence)', () => {
        throw new Error(`real-database suite « ${name} » has no database URL (CERTS_DB_URL / DELEGATION_DB_URL unset) — it would have been skipped`);
      });
    });
    return;
  }
  if (url) process.env.DATABASE_URL = url; // before the body's own imports of config/database.ts
  jest.setTimeout(REAL_DB_TEST_TIMEOUT_MS);
  (url ? describe : describe.skip)(name, () => {
    let release: (() => Promise<void>) | undefined;
    beforeAll(async () => {
      release = await lockSharedDb(url!);
      const prisma = (await import('../../src/config/database.js')).default;
      const [{ db }] = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
      const wanted = new URL(url!).pathname.replace(/^\//, '');
      if (db !== wanted) throw new Error(`real-database suite « ${name} »: Prisma is connected to « ${db} », not its database « ${wanted} » — config/database.ts was imported before DATABASE_URL was set (import it after, or set DATABASE_URL first)`);
    }, LOCK_WAIT_MS);
    body();
    afterAll(async () => { await release?.(); });
  });
}
