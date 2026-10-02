// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L3 — direct issuance: a public DNS_WILDCARD domain may issue its own
 * certificates with its OWN DNS credential (any provider) instead of the hub + CNAME
 * delegation. This module holds the rule and the zone check:
 *  - not for HTTP_PER_HOST (no DNS credential at all) nor for an internal domain (local suffix /
 *    Technitium zone: forced to the hub, no public zone);
 *  - the credential must exist and be active;
 *  - the domain's zone should be in the credential's account (checked, advisory).
 */
import prisma from '../../config/database.js';
import { isInternalDomain } from './certMode.js';

export type DirectIssuanceDecision = { ok: true; acmeCredentialId: string | null } | { ok: false; error: string };

export async function validateDirectIssuance(
  acmeCredentialId: string | null | undefined,
  ctx: { certMode: string; isLocal: boolean },
  deps: { findCredential?: (id: string) => Promise<{ id: string; isActive: boolean; provider: string } | null> } = {},
): Promise<DirectIssuanceDecision> {
  if (!acmeCredentialId) return { ok: true, acmeCredentialId: null };
  if (ctx.certMode === 'HTTP_PER_HOST') return { ok: false, error: 'Direct issuance needs DNS-01 (DNS_WILDCARD): an HTTP_PER_HOST domain uses no DNS credential' };
  if (ctx.isLocal) return { ok: false, error: 'An internally-resolved domain issues through the hub credential; direct issuance is for public zones' };
  const find = deps.findCredential ?? (async (id: string) => prisma.dnsCredential.findUnique({ where: { id }, select: { id: true, isActive: true, provider: true } }));
  const cred = await find(acmeCredentialId);
  if (!cred) return { ok: false, error: 'Unknown emission credential' };
  if (!cred.isActive) return { ok: false, error: 'The emission credential is deactivated' };
  return { ok: true, acmeCredentialId: cred.id };
}

/** Internal = local suffix or Technitium zone (same rule as certMode). */
export const isInternalName = (name: string) => isInternalDomain(name);

export interface DirectZoneCheck {
  name: string;
  mode: 'direct';
  provider: string;
  /** The account zone that contains the domain (apex or parent), null when none does. */
  zone: string | null;
  inAccount: boolean;
  warning: string | null;
}

const norm = (z: string) => z.trim().toLowerCase().replace(/\.$/, '');

/** Pure: is `name` the apex or a sub-name of one of the account's zones? Longest match wins. */
export function matchZone(name: string, zones: readonly string[]): string | null {
  const n = norm(name);
  const hits = zones.map(norm).filter(z => n === z || n.endsWith(`.${z}`)).sort((a, b) => b.length - a.length);
  return hits[0] ?? null;
}

export async function checkDirectZone(name: string, provider: string, listZones: () => Promise<string[]>, timeoutMs = 8_000): Promise<DirectZoneCheck> {
  try {
    const zones = await Promise.race([listZones(), new Promise<string[]>((_, rej) => setTimeout(() => rej(new Error(`${provider} did not answer within ${timeoutMs}ms`)), timeoutMs).unref?.())]);
    const zone = matchZone(name, zones);
    return { name: norm(name), mode: 'direct', provider, zone, inAccount: zone !== null, warning: zone ? null : `No zone of this ${provider} account contains ${norm(name)} (${zones.length} zone(s) visible). Check the credential's zone permissions.` };
  } catch (err) {
    return { name: norm(name), mode: 'direct', provider, zone: null, inAccount: false, warning: `Zone check unavailable: ${(err as Error).message}` };
  }
}
