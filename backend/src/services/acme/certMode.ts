// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A1 — per-domain ACME mode guard.
 *
 * HTTP_PER_HOST needs Let's Encrypt to reach the domain on port 80: impossible for a
 * pure local suffix (.lan, .local…) and pointless for a domain resolved by the internal
 * DNS (Technitium zone, lan-only). Both are pinned to DNS_WILDCARD, whatever the client
 * asked. Generators do not read certMode yet (A2/A3); the model is just kept honest.
 */
import type { CertMode } from '@prisma/client';
import prisma from '../../config/database.js';
import dnsService from '../dnsService.js';
import { localZoneNames } from '../dns/localZoneMarker.js';

export const DEFAULT_CERT_MODE: CertMode = 'DNS_WILDCARD';

export interface CertModeDecision { certMode: CertMode; forced: boolean; reason: string | null }

/** A domain resolved internally can only do DNS-01: local suffix, or a Technitium zone of that name. */
export async function isInternalDomain(name: string, { zones }: { zones?: Set<string> } = {}): Promise<boolean> {
  if (dnsService.isLocalDomain(name)) return true;
  const known = zones ?? await localZoneNames({ staleOnError: true });
  return known.has(name.toLowerCase());
}

/** Resolve the mode to persist for `name`; `requested` undefined keeps `current` (or the default). */
export async function resolveCertMode(name: string, requested: CertMode | undefined, current: CertMode = DEFAULT_CERT_MODE): Promise<CertModeDecision> {
  const wanted: CertMode = requested ?? current;
  if (wanted === 'HTTP_PER_HOST' && await isInternalDomain(name)) {
    return { certMode: 'DNS_WILDCARD', forced: true, reason: 'HTTP_PER_HOST is only possible for a public domain: an internally-resolved domain (local suffix or Technitium zone) cannot answer an HTTP-01 challenge on port 80. Kept on DNS_WILDCARD.' };
  }
  return { certMode: wanted, forced: false, reason: null };
}

/** Called when a Technitium zone is created for a domain: it can no longer do HTTP-01. */
export async function pinWildcardForLocalZone(domainName: string): Promise<void> {
  const { count } = await prisma.domain.updateMany({ where: { name: domainName.toLowerCase(), certMode: 'HTTP_PER_HOST' }, data: { certMode: 'DNS_WILDCARD' } });
  if (count > 0) console.log(`[CertMode] ${domainName}: local zone created → certMode pinned to DNS_WILDCARD (HTTP-01 impossible internally)`);
}
