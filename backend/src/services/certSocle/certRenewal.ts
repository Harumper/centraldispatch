// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — scheduled renewal (daily, only when the issuer flag is on). A CENTRAL
 * certificate of the current directory is renewed when it expires within 30 days. Bounded (5 per
 * run, soonest first), idempotent (a renewed row is no longer due; one run at a time), and a
 * failure backs the row off exponentially instead of retrying every run. ISOLATED rows belong to
 * their consumer, which renews them itself (later lots). Lot C1: every outcome is notified, and
 * `renewalHealth` lists what is failing (certsMaster status).
 */
import prisma from '../../config/database.js';
import { acmeDirectory } from './certDirectory.js';
import { recordRenewalFailure, type Challenge, type Custody } from './certStore.js';
import { issueAndStore } from './certIssuance.js';
import { notifyCertificateRenewed, notifyCertificateRenewalFailed } from '../notification/eventNotifiers.js';
import { outsideOf, allDomainNames } from './domainOwnership.js';

/**
 * Lot C3 — a consumer's row (an agent's CENTRAL certificate) is renewed only while that consumer may
 * still hold it: not revoked, and every name still in its perimeter (most specific domain). Else the
 * row records why and is left to expire — nothing is issued for a consumer that lost the names.
 */
async function consumerMayRenew(row: { id: string; consumerId: string | null; names: string[] }, all: () => Promise<string[]>): Promise<boolean> {
  if (!row.consumerId) return true;
  const c = await prisma.certConsumer.findUnique({ where: { id: row.consumerId }, select: { revokedAt: true, domains: { select: { domain: { select: { name: true } } } } } });
  const outside = c && !c.revokedAt ? outsideOf(row.names, c.domains.map((d) => d.domain.name), await all()) : row.names;
  if (!outside.length) return true;
  await prisma.issuedCertificate.update({ where: { id: row.id }, data: { lastError: `not renewed: its consumer is revoked or no longer holds ${outside.join(', ')}`, nextAttemptAt: new Date(Date.now() + 86_400_000) } }); // re-checked daily, never hogging the 5 slots
  return false;
}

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
    let universe: string[] | null = null;
    const all = async () => (universe ??= await allDomainNames());
    for (const row of rows) {
      if (!(await consumerMayRenew(row, all))) continue;
      try {
        await issue({ names: row.names, challenge: row.challenge as Challenge, custody: row.custody as Custody, consumerId: row.consumerId }, { directory });
        renewed++;
        await notifyCertificateRenewed(row.nameKey).catch((e) => console.error('[Certs] renewal notification failed:', (e as Error).message));
      } catch (error) {
        failed++;
        await recordRenewalFailure(row.id, row.renewFailures, (error as Error).message, now);
        console.error(`[Certs] renewal of ${row.nameKey} failed:`, (error as Error).message);
        // lot C1: never silent — once the Master serves CD's files, the socle is its only renewer
        await notifyCertificateRenewalFailed(row.nameKey, (error as Error).message).catch((e) => console.error('[Certs] renewal-failure notification failed:', (e as Error).message));
      }
    }
    if (rows.length) console.log(`[Certs] renewal run: ${rows.length} due, ${renewed} renewed, ${failed} failed`);
    return { due: rows.length, renewed, failed };
  } finally {
    running = false;
  }
}

/** Lot C1 — certificates whose renewal is failing (current directory): what `certsMaster status` shows. */
export async function renewalHealth(directory: string = acmeDirectory()) {
  const rows = await prisma.issuedCertificate.findMany({
    where: { directory, custody: 'CENTRAL', OR: [{ renewFailures: { gt: 0 } }, { lastError: { not: null } }] },
    select: { nameKey: true, notAfter: true, renewFailures: true, lastError: true, nextAttemptAt: true }, orderBy: { notAfter: 'asc' },
  });
  return rows.map((r) => ({ names: r.nameKey, notAfter: r.notAfter, renewFailures: r.renewFailures, lastError: r.lastError, nextAttemptAt: r.nextAttemptAt }));
}
