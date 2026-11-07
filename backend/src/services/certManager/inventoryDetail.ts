// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — one certificate in detail: its inventory row + its issuance history (CertIssuanceLog, the
 * same rows the rate limits count) + what the limits still allow; the serial number and the issuing CA
 * come from the live TLS probe (not stored), fetched on demand only (`probeFor`) — never for the list.
 */
import prisma from '../../config/database.js';
import { baseOf, baseDomainOf } from '../certSocle/certNames.js';
import { countAttempts, rateLimitReason, LIMITS } from '../certSocle/rateLimit.js';
import { probeCertificate } from '../certificates/tlsProbe.js';
import { inventoryRow } from './inventory.js';

/** The name a live handshake checks: the first non-wildcard name (a wildcard: its base). */
export const probeHost = (names: string[]): string => baseOf(names.find((n) => !n.startsWith('*.')) ?? names[0] ?? '');

export async function certificateDetail(id: string, now: Date = new Date()) {
  const row = await inventoryRow(id, now);
  if (!row) return null;
  const [history, domains] = await Promise.all([
    // CD's own attempts only (a former consumer's logs stay apart, like its row — inventory.ts)
    prisma.certIssuanceLog.findMany({ where: { nameKey: row.nameKey, consumerId: null }, orderBy: { createdAt: 'desc' }, take: 50, select: { ok: true, error: true, directory: true, createdAt: true } }),
    prisma.domain.findMany({ select: { name: true } }),
  ]);
  const baseDomain = baseDomainOf(row.names, domains.map((d) => d.name));
  const counts = await countAttempts({ baseDomain, nameKey: row.nameKey, directory: row.directory }, now);
  const left = (limit: number, used: number) => ({ used, limit, left: Math.max(0, limit - used) });
  return {
    ...row, probeHost: probeHost(row.names), history,
    rateLimit: {
      baseDomain,
      domainWeek: left(LIMITS.perDomainWeek, counts.domainWeek),
      failedHour: left(LIMITS.failedPerNameSetHour, counts.nameSetFailedHour),
      blocked: rateLimitReason(counts, baseDomain), // lot E4: no per-consumer budget any more
    },
  };
}

/** The certificate actually served for it, probed now (serial, issuing CA, SANs, validity). */
export async function probeFor(id: string) {
  const row = await prisma.issuedCertificate.findFirst({ where: { id, consumerId: null }, select: { names: true } }); // as the detail: CD's rows only
  return row ? probeCertificate(probeHost(row.names)) : null;
}
