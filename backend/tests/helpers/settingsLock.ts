/**
 * Lot C4 — the real-database suites that change the ONE shared AppSettings row (masterTlsSource, the
 * hub credential, the replicas…) run one at a time when they share a database (DELEGATION_DB_URL =
 * CERTS_DB_URL): a PostgreSQL advisory lock held for the whole suite, on a connection of its own. No
 * failure is hidden — they simply stop interleaving; every other suite keeps running in parallel.
 */
import pg from 'pg';

const SETTINGS_LOCK = 4_242_001;

/** Waits for the lock (other such suites finish first); returns its release. */
export async function lockSettings(url: string): Promise<() => Promise<void>> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('SELECT pg_advisory_lock($1)', [SETTINGS_LOCK]);
  return async () => {
    await client.query('SELECT pg_advisory_unlock($1)', [SETTINGS_LOCK]).catch(() => {});
    await client.end().catch(() => {});
  };
}
