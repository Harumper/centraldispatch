// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-4a — the domains' issuance split, PURE and read only, from the domain list the page already reads: Let's
 * Encrypt domains in DNS-01 through the hub (DNS delegation), in DNS-01 with their OWN credential (direct issuance), in
 * HTTP-01. Plus what the Emission screen must say when there is no hub while domains issue directly (B5): with the
 * Master's own Traefik ACME, their direct credentials are not injected into it (no hub = no DNS-01 resolver there);
 * with CD's files, CD issues with them — information only. The server stays the judge.
 */
export interface EmissionSplit { hub: number; direct: number; http: number }
type D = { certificateType?: string | null; certMode?: string | null; acmeCredentialId?: string | null };

export function emissionSplit(domains: readonly D[]): EmissionSplit {
  const le = domains.filter((d) => (d.certificateType ?? 'LETSENCRYPT') === 'LETSENCRYPT');
  const dns = le.filter((d) => (d.certMode ?? 'DNS_WILDCARD') === 'DNS_WILDCARD');
  return { hub: dns.filter((d) => !d.acmeCredentialId).length, direct: dns.filter((d) => !!d.acmeCredentialId).length, http: le.length - dns.length };
}

/** B5 — no hub while domains issue directly: a warning with the Master's own ACME, an information with CD's files. */
export function noHubAdvice(split: EmissionSplit, hubConfigured: boolean, masterTlsSource: string | null | undefined): 'warn' | 'info' | null {
  if (hubConfigured || split.direct === 0) return null;
  return masterTlsSource === 'CD_FILES' ? 'info' : 'warn';
}
