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
 */
import pg from 'pg';
import { describe, beforeAll, afterAll } from '@jest/globals';

const SHARED_DB_LOCK = 4_242_001;
/** A suite may wait for every other real-database suite to finish first. */
export const LOCK_WAIT_MS = 15 * 60_000;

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
  (url ? describe : describe.skip)(name, () => {
    let release: (() => Promise<void>) | undefined;
    beforeAll(async () => { release = await lockSharedDb(url!); }, LOCK_WAIT_MS);
    body();
    afterAll(async () => { await release?.(); });
  });
}
