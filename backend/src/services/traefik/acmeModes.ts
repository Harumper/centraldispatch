/**
 * ACME modes (Lot A2) — which certificate resolvers an emitting instance declares,
 * from the certMode of the domains it issues certificates for: its own domains and,
 * for a Master, the domains of its child dispatchers (the Master terminates TLS).
 *
 *  - `letsencrypt`      : the existing resolver (DNS-01 wildcard flow; name and
 *                         acme.json UNCHANGED so current certificates stay valid).
 *                         Declared when at least one domain in scope is DNS_WILDCARD —
 *                         or when the instance has no domain yet (today's behaviour).
 *  - `letsencrypt-http` : HTTP-01 on the HTTP entry point, its own storage file.
 *                         Declared only when a domain in scope is HTTP_PER_HOST.
 * A missing certMode (older payloads, tests) counts as DNS_WILDCARD, the DB default.
 * Routers only start using the HTTP resolver in Lot A3.
 */
export const DNS_RESOLVER = 'letsencrypt';
export const HTTP_RESOLVER = 'letsencrypt-http';
export const DEFAULT_ACME_STORAGE = '/letsencrypt/acme.json';
export const HTTP_ACME_STORAGE = '/letsencrypt/acme-http.json';

export interface DomainCertMode { certMode?: string | null }
export interface InstanceCertScope {
  domains?: DomainCertMode[] | null;
  children?: Array<{ domains?: DomainCertMode[] | null }> | null;
}

export interface CertModeCounts { total: number; dnsWildcard: number; httpPerHost: number }

export function certModesInScope(instance: InstanceCertScope): CertModeCounts {
  const scope: DomainCertMode[] = [
    ...(instance.domains ?? []),
    ...(instance.children ?? []).flatMap(c => c.domains ?? []),
  ];
  const httpPerHost = scope.filter(d => d.certMode === 'HTTP_PER_HOST').length;
  return { total: scope.length, httpPerHost, dnsWildcard: scope.length - httpPerHost };
}

/** DNS-01 resolver (and the OVH_* it needs): any DNS_WILDCARD domain, or no domain at all yet. */
export function needsDnsResolver(instance: InstanceCertScope): boolean {
  const c = certModesInScope(instance);
  return c.total === 0 || c.dnsWildcard > 0;
}

/** HTTP-01 resolver: only when a domain asks for per-host certificates. */
export function needsHttpResolver(instance: InstanceCertScope): boolean {
  return certModesInScope(instance).httpPerHost > 0;
}
