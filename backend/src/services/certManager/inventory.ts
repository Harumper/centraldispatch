// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — the certificate inventory (read only): CentralDispatch's own certificates (lot D1-back: a row
 * left by a former consumer — consumerId set — is neither listed nor readable here; CD never renews it) with
 * what the UI needs to tell at a glance where TLS ends:
 *  - cran: derived — the most specific CD domain of its names gives the wish (tlsTermination) and where TLS
 *    ends now (tlsTerminationActive), a handover when they differ;
 *  - state: EXPIRED, FAILING (renewFailures / lastError), RENEWING (a RENEW job queued or running),
 *    EXPIRING (< 30 days), VALID.
 * Names, dates and fingerprints only — never a key.
 */
import prisma from '../../config/database.js';
import { mostSpecificDomain } from '../certSocle/domainOwnership.js';
import { LETSENCRYPT_STAGING } from '../certSocle/certDirectory.js';
import { RENEW_BEFORE_DAYS } from '../certSocle/certRenewal.js';

export type CertState = 'EXPIRED' | 'FAILING' | 'RENEWING' | 'EXPIRING' | 'VALID';
export type CranFilter = 'MASTER' | 'DISPATCHER' | 'HANDOVER';
export interface InventoryFilters { state?: CertState[]; expiringWithinDays?: number; cran?: CranFilter; sort?: 'expiry' | 'state' | 'name' }

const STATE_ORDER: CertState[] = ['EXPIRED', 'FAILING', 'RENEWING', 'EXPIRING', 'VALID'];
const DAY = 86_400_000;

const ROW_SELECT = {
  id: true, nameKey: true, names: true, directory: true, challenge: true, custody: true,
  fingerprint: true, notBefore: true, notAfter: true, renewFailures: true, lastError: true, nextAttemptAt: true, updatedAt: true,
} as const;
type Row = { id: string; nameKey: string; names: string[]; directory: string; challenge: string; custody: string; fingerprint: string; notBefore: Date; notAfter: Date; renewFailures: number; lastError: string | null; nextAttemptAt: Date | null; updatedAt: Date };

function stateOf(r: Row, renewing: Set<string>, now: number): CertState {
  if (r.notAfter.getTime() <= now) return 'EXPIRED';
  if (r.renewFailures > 0 || r.lastError) return 'FAILING';
  if (renewing.has(r.id)) return 'RENEWING';
  if (r.notAfter.getTime() - now < RENEW_BEFORE_DAYS * DAY) return 'EXPIRING';
  return 'VALID';
}

/** Rows enriched with cran and state (unfiltered). */
async function enrich(rows: Row[], now: Date) {
  const [domains, jobs] = await Promise.all([
    prisma.domain.findMany({ select: { id: true, name: true, tlsTermination: true, tlsTerminationActive: true } }),
    prisma.certJob.findMany({ where: { kind: 'RENEW', status: { in: ['PENDING', 'RUNNING'] } }, select: { payload: true } }),
  ]);
  const renewing = new Set(jobs.map((j) => String((j.payload as { certificateId?: unknown } | null)?.certificateId ?? '')));
  const byName = new Map(domains.map((d) => [d.name.toLowerCase(), d]));
  return rows.map((r) => {
    const owning = mostSpecificDomain(r.names[0] ?? '', domains.map((d) => d.name));
    const d = owning ? byName.get(owning) : undefined;
    const cran = { kind: (d?.tlsTerminationActive ?? null) as 'MASTER' | 'DISPATCHER' | null, wish: d?.tlsTermination ?? null, active: d?.tlsTerminationActive ?? null, handover: !!d && d.tlsTermination !== d.tlsTerminationActive, domain: d ? { id: d.id, name: d.name } : null };
    return {
      id: r.id, names: r.names, nameKey: r.nameKey, directory: r.directory, staging: r.directory === LETSENCRYPT_STAGING, challenge: r.challenge, custody: r.custody,
      cran, state: stateOf(r, renewing, now.getTime()), notBefore: r.notBefore, notAfter: r.notAfter,
      daysLeft: Math.floor((r.notAfter.getTime() - now.getTime()) / DAY), fingerprint: r.fingerprint,
      renewFailures: r.renewFailures, lastError: r.lastError, nextAttemptAt: r.nextAttemptAt, updatedAt: r.updatedAt,
    };
  });
}
export type InventoryRow = Awaited<ReturnType<typeof enrich>>[number];

const matches = (row: InventoryRow, f: InventoryFilters): boolean => {
  if (f.state?.length && !f.state.includes(row.state)) return false;
  if (f.expiringWithinDays !== undefined && row.daysLeft > f.expiringWithinDays) return false;
  if (f.cran === 'HANDOVER' && !row.cran.handover) return false;
  if (f.cran && f.cran !== 'HANDOVER' && row.cran.kind !== f.cran) return false;
  return true;
};

const SORTS: Record<NonNullable<InventoryFilters['sort']>, (a: InventoryRow, b: InventoryRow) => number> = {
  expiry: (a, b) => a.notAfter.getTime() - b.notAfter.getTime(),
  state: (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.notAfter.getTime() - b.notAfter.getTime(),
  name: (a, b) => a.nameKey.localeCompare(b.nameKey),
};

export async function inventory(filters: InventoryFilters = {}, now: Date = new Date()): Promise<InventoryRow[]> {
  const rows = await prisma.issuedCertificate.findMany({ where: { consumerId: null }, select: ROW_SELECT }); // CD's own rows only (option ii)
  return (await enrich(rows, now)).filter((r) => matches(r, filters)).sort(SORTS[filters.sort ?? 'expiry']);
}

/** One certificate (null when unknown — or a former consumer's row: not CD's, never shown). */
export async function inventoryRow(id: string, now: Date = new Date()): Promise<InventoryRow | null> {
  const row = await prisma.issuedCertificate.findFirst({ where: { id, consumerId: null }, select: ROW_SELECT });
  return row ? (await enrich([row], now))[0] : null;
}
