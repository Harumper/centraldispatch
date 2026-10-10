// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — scheduled renewal (daily, only when the issuer flag is on). A CENTRAL
 * certificate of the current directory is renewed when it expires within 30 days. Bounded (5 per
 * run, soonest first), idempotent (a renewed row is no longer due; one run at a time), and a
 * failure backs the row off exponentially instead of retrying every run. ISOLATED rows belong to
 * their consumer, which renews them itself (later lots).
 */
import prisma from '../../config/database.js';
import { acmeDirectory } from './certDirectory.js';
import { recordRenewalFailure, type Challenge, type Custody } from './certStore.js';
import { issueAndStore } from './certIssuance.js';

export const RENEW_BEFORE_DAYS = 30;
export const MAX_RENEWALS_PER_RUN = 5;

export interface RenewalDeps { now?: Date; directory?: string; issue?: typeof issueAndStore }
export type RenewalResult = { skipped: 'already-running' } | { due: number; renewed: number; failed: number };

let running = false;

export async function renewDue(deps: RenewalDeps = {}): Promise<RenewalResult> {
  if (running) return { skipped: 'already-running' };
  running = true;
  try {
    const now = deps.now ?? new Date();
    const directory = deps.directory ?? acmeDirectory();
    const issue = deps.issue ?? issueAndStore;
    const rows = await prisma.issuedCertificate.findMany({
      where: { directory, custody: 'CENTRAL', notAfter: { lte: new Date(now.getTime() + RENEW_BEFORE_DAYS * 86_400_000) }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
      orderBy: { notAfter: 'asc' }, take: MAX_RENEWALS_PER_RUN,
    });
    let renewed = 0; let failed = 0;
    for (const row of rows) {
      try {
        await issue({ names: row.names, challenge: row.challenge as Challenge, custody: row.custody as Custody, consumerId: row.consumerId }, { directory });
        renewed++;
      } catch (error) {
        failed++;
        await recordRenewalFailure(row.id, row.renewFailures, (error as Error).message, now);
        console.error(`[Certs] renewal of ${row.nameKey} failed:`, (error as Error).message);
      }
    }
    if (rows.length) console.log(`[Certs] renewal run: ${rows.length} due, ${renewed} renewed, ${failed} failed`);
    return { due: rows.length, renewed, failed };
  } finally {
    running = false;
  }
}
