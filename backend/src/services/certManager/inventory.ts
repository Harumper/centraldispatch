// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — the certificate inventory (read only): every IssuedCertificate with what the UI needs to
 * tell at a glance who holds the key and where TLS ends:
 *  - owner: CD's own edge, or a consumer — a backend agent ("Backend (agent)"), a Dispatcher identity,
 *    a standby host, another broker consumer;
 *  - cran: derived — a backend agent's certificate is BACKEND (no enum value: from its owner); else the
 *    most specific CD domain of its names gives the wish (tlsTermination) and where TLS ends now
 *    (tlsTerminationActive), a handover when they differ;
 *  - state: EXPIRED, FAILING (renewFailures / lastError), RENEWING (a RENEW job queued or running),
 *    EXPIRING (< 30 days), VALID.
 * Names, dates and fingerprints only — never a key.
 */
import prisma from '../../config/database.js';
import { mostSpecificDomain } from '../certSocle/domainOwnership.js';
import { LETSENCRYPT_STAGING } from '../certSocle/certDirectory.js';
import { RENEW_BEFORE_DAYS } from '../certSocle/certRenewal.js';

export type CertState = 'EXPIRED' | 'FAILING' | 'RENEWING' | 'EXPIRING' | 'VALID';
export type OwnerKind = 'CD' | 'AGENT' | 'DISPATCHER' | 'STANDBY' | 'CONSUMER';
export type CranFilter = 'MASTER' | 'DISPATCHER' | 'BACKEND' | 'HANDOVER';
export interface InventoryFilters { state?: CertState[]; expiringWithinDays?: number; cran?: CranFilter; owner?: 'CD' | 'CONSUMER' | 'AGENT'; sort?: 'expiry' | 'state' | 'name' }

const STATE_ORDER: CertState[] = ['EXPIRED', 'FAILING', 'RENEWING', 'EXPIRING', 'VALID'];
const DAY = 86_400_000;

const ROW_SELECT = {
  id: true, nameKey: true, names: true, directory: true, challenge: true, custody: true, consumerId: true, owner: true,
  fingerprint: true, notBefore: true, notAfter: true, renewFailures: true, lastError: true, nextAttemptAt: true, updatedAt: true,
} as const;
type Row = { id: string; nameKey: string; names: string[]; directory: string; challenge: string; custody: string; consumerId: string | null; fingerprint: string; notBefore: Date; notAfter: Date; renewFailures: number; lastError: string | null; nextAttemptAt: Date | null; updatedAt: Date };

function stateOf(r: Row, renewing: Set<string>, now: number): CertState {
  if (r.notAfter.getTime() <= now) return 'EXPIRED';
  if (r.renewFailures > 0 || r.lastError) return 'FAILING';
  if (renewing.has(r.id)) return 'RENEWING';
  if (r.notAfter.getTime() - now < RENEW_BEFORE_DAYS * DAY) return 'EXPIRING';
  return 'VALID';
}

/** Rows enriched with owner, cran and state (unfiltered). */
async function enrich(rows: Row[], now: Date) {
  const consumerIds = [...new Set(rows.map((r) => r.consumerId).filter((c): c is string => !!c))];
  const [consumers, domains, jobs] = await Promise.all([
    consumerIds.length ? prisma.certConsumer.findMany({ where: { id: { in: consumerIds } }, select: { id: true, name: true, backendId: true, instanceId: true, standbyHost: { select: { id: true } } } }) : [],
    prisma.domain.findMany({ select: { id: true, name: true, tlsTermination: true, tlsTerminationActive: true } }),
    prisma.certJob.findMany({ where: { kind: 'RENEW', status: { in: ['PENDING', 'RUNNING'] } }, select: { payload: true } }),
  ]);
  const renewing = new Set(jobs.map((j) => String((j.payload as { certificateId?: unknown } | null)?.certificateId ?? '')));
  const byConsumer = new Map(consumers.map((c) => [c.id, c]));
  const byName = new Map(domains.map((d) => [d.name.toLowerCase(), d]));
  return rows.map((r) => {
    const c = r.consumerId ? byConsumer.get(r.consumerId) : undefined;
    const kind: OwnerKind = !r.consumerId ? 'CD' : c?.backendId ? 'AGENT' : c?.instanceId ? 'DISPATCHER' : c?.standbyHost ? 'STANDBY' : 'CONSUMER';
    const owning = mostSpecificDomain(r.names[0] ?? '', domains.map((d) => d.name));
    const d = owning ? byName.get(owning) : undefined;
    const cran = kind === 'AGENT'
      ? { kind: 'BACKEND' as const, wish: null, active: null, handover: false, domain: null }
      : { kind: (d?.tlsTerminationActive ?? null) as 'MASTER' | 'DISPATCHER' | null, wish: d?.tlsTermination ?? null, active: d?.tlsTerminationActive ?? null, handover: !!d && d.tlsTermination !== d.tlsTerminationActive, domain: d ? { id: d.id, name: d.name } : null };
    return {
      id: r.id, names: r.names, nameKey: r.nameKey, directory: r.directory, staging: r.directory === LETSENCRYPT_STAGING, challenge: r.challenge, custody: r.custody,
      owner: { kind, consumerId: r.consumerId, name: c?.name ?? null },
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
  if (f.owner === 'CD' && row.owner.kind !== 'CD') return false;
  if (f.owner === 'CONSUMER' && row.owner.kind === 'CD') return false;
  if (f.owner === 'AGENT' && row.owner.kind !== 'AGENT') return false;
  return true;
};

const SORTS: Record<NonNullable<InventoryFilters['sort']>, (a: InventoryRow, b: InventoryRow) => number> = {
  expiry: (a, b) => a.notAfter.getTime() - b.notAfter.getTime(),
  state: (a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || a.notAfter.getTime() - b.notAfter.getTime(),
  name: (a, b) => a.nameKey.localeCompare(b.nameKey),
};

export async function inventory(filters: InventoryFilters = {}, now: Date = new Date()): Promise<InventoryRow[]> {
  const rows = await prisma.issuedCertificate.findMany({ select: ROW_SELECT });
  return (await enrich(rows, now)).filter((r) => matches(r, filters)).sort(SORTS[filters.sort ?? 'expiry']);
}

/** One certificate (null when unknown). */
export async function inventoryRow(id: string, now: Date = new Date()): Promise<InventoryRow | null> {
  const row = await prisma.issuedCertificate.findUnique({ where: { id }, select: ROW_SELECT });
  return row ? (await enrich([row], now))[0] : null;
}
