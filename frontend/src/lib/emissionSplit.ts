// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-4a — the domains' issuance split, PURE and read only, from the domain list the page already reads: Let's
 * Encrypt domains in DNS-01 through the hub (DNS delegation), and in HTTP-01. Lot D3: no « direct issuance » any more
 * (a domain's own credential), hence no « no hub while domains issue directly » advice either. The server stays the judge.
 */
export interface EmissionSplit { hub: number; http: number }
type D = { certificateType?: string | null; certMode?: string | null };

export function emissionSplit(domains: readonly D[]): EmissionSplit {
  const le = domains.filter((d) => (d.certificateType ?? 'LETSENCRYPT') === 'LETSENCRYPT');
  const dns = le.filter((d) => (d.certMode ?? 'DNS_WILDCARD') === 'DNS_WILDCARD');
  return { hub: dns.length, http: le.length - dns.length };
}
