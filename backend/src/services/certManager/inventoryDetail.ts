// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — one certificate in detail: its inventory row + its issuance history (CertIssuanceLog, the
 * same rows the rate limits count) + what the limits still allow; the serial number and the issuing CA
 * come from the live TLS probe (not stored), fetched on demand only (`probeFor`) — never for the list.
 */
import prisma from '../../config/database.js';
import { baseOf, baseDomainOf } from '../certSocle/certNames.js';
import { countAttempts, rateLimitReason, LIMITS, consumerDayLimit } from '../certSocle/rateLimit.js';
import { probeCertificate } from '../certificates/tlsProbe.js';
import { inventoryRow } from './inventory.js';

/** The name a live handshake checks: the first non-wildcard name (a wildcard: its base). */
export const probeHost = (names: string[]): string => baseOf(names.find((n) => !n.startsWith('*.')) ?? names[0] ?? '');

export async function certificateDetail(id: string, now: Date = new Date()) {
  const row = await inventoryRow(id, now);
  if (!row) return null;
  const consumerId = row.owner.consumerId;
  const [history, domains, perimeter] = await Promise.all([
    prisma.certIssuanceLog.findMany({ where: { nameKey: row.nameKey, consumerId }, orderBy: { createdAt: 'desc' }, take: 50, select: { ok: true, error: true, directory: true, createdAt: true } }),
    prisma.domain.findMany({ select: { name: true } }),
    consumerId ? prisma.certConsumerDomain.count({ where: { consumerId } }) : Promise.resolve(0),
  ]);
  const baseDomain = baseDomainOf(row.names, domains.map((d) => d.name));
  const counts = await countAttempts({ baseDomain, nameKey: row.nameKey, directory: row.directory, consumerId }, now);
  const consumerLimit = consumerDayLimit(perimeter);
  const left = (limit: number, used: number) => ({ used, limit, left: Math.max(0, limit - used) });
  return {
    ...row, probeHost: probeHost(row.names), history,
    rateLimit: {
      baseDomain,
      domainWeek: left(LIMITS.perDomainWeek, counts.domainWeek),
      failedHour: left(LIMITS.failedPerNameSetHour, counts.nameSetFailedHour),
      consumerDay: counts.consumerDay === null ? null : left(consumerLimit, counts.consumerDay),
      blocked: rateLimitReason(counts, baseDomain, consumerLimit),
    },
  };
}

/** The certificate actually served for it, probed now (serial, issuing CA, SANs, validity). */
export async function probeFor(id: string) {
  const row = await prisma.issuedCertificate.findUnique({ where: { id }, select: { names: true } });
  return row ? probeCertificate(probeHost(row.names)) : null;
}
