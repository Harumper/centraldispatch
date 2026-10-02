// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ACME modes (Lot A4) — pure helpers behind the per-domain cert mode UI.
 *
 *  DNS_WILDCARD  : one wildcard certificate per domain (DNS-01 through the hub credential).
 *  HTTP_PER_HOST : one certificate per known host (root + each concrete route sub-domain),
 *                  validated on port 80, no DNS credential — public domains only.
 */
import type { CertMode } from '../types/models';

/** Above this many per-host certificates, warn about Let's Encrypt rate limits (50 / registered domain / week). */
export const HTTP_PER_HOST_RATE_LIMIT_THRESHOLD = 20;
export const DEFAULT_CERT_MODE: CertMode = 'DNS_WILDCARD';

export interface RouteLike { subdomain?: string | null; enabled?: boolean }

const isWildcard = (sub: string) => sub.startsWith('*');
const concreteSub = (r: RouteLike): string | null => {
  const sub = (r.subdomain ?? '@').trim();
  return sub === '' || sub === '@' || isWildcard(sub) ? null : sub;
};

/** Certificates HTTP-01 would request for this domain: the root + each distinct concrete sub-domain of an enabled route. */
export function perHostCertCount(routes: RouteLike[]): number {
  const subs = new Set(routes.filter(r => r.enabled !== false).map(concreteSub).filter((s): s is string => s !== null));
  return 1 + subs.size;
}

/** Enabled routes exist but none has a concrete host → only the root would get a certificate in per-host mode. */
export function onlyWildcardRoutes(routes: RouteLike[]): boolean {
  const enabled = routes.filter(r => r.enabled !== false);
  return enabled.length > 0 && enabled.every(r => concreteSub(r) === null && isWildcard((r.subdomain ?? '').trim()));
}

export type CertModeWarning = 'rateLimit' | 'wildcardOnly' | 'dnsWithoutHub';

export function certModeWarnings({ certMode, routes, dns01Configured }: { certMode: CertMode; routes: RouteLike[]; dns01Configured: boolean | undefined }): CertModeWarning[] {
  const out: CertModeWarning[] = [];
  if (certMode === 'HTTP_PER_HOST') {
    if (perHostCertCount(routes) >= HTTP_PER_HOST_RATE_LIMIT_THRESHOLD) out.push('rateLimit');
    if (onlyWildcardRoutes(routes)) out.push('wildcardOnly');
  } else if (dns01Configured === false) {
    out.push('dnsWithoutHub');
  }
  return out;
}

/**
 * HTTP-01 is impossible for a domain resolved internally: a local suffix, an existing
 * Technitium zone, or (wizard) a zone about to be created. The backend forces DNS_WILDCARD
 * anyway (A1); the UI must show WHY the option is unavailable instead of silently reverting.
 */
export function isCertModeLocked({ localName, localZone, setupLocalDns }: { localName: boolean; localZone?: boolean; setupLocalDns?: boolean }): boolean {
  return localName || !!localZone || !!setupLocalDns;
}
