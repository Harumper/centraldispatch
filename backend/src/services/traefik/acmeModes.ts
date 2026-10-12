// SPDX-License-Identifier: AGPL-3.0-or-later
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
 *
 * Multi-provider L2: one DNS-01 resolver PER PROVIDER in use. The OVH one keeps the legacy
 * name `letsencrypt` and acme.json (certificates stay valid, YAML byte-identical for an
 * all-OVH setup); any other provider gets `letsencrypt-dns-<provider>` with its own storage.
 * A domain's effective emission credential is its own (`acmeCredential`, wired in L3) or the
 * hub's; its routers reference the resolver of that credential's provider.
 */
export const DNS_RESOLVER = 'letsencrypt';
export const HTTP_RESOLVER = 'letsencrypt-http';
export const DEFAULT_ACME_STORAGE = '/letsencrypt/acme.json';
export const HTTP_ACME_STORAGE = '/letsencrypt/acme-http.json';

export interface DomainCertMode {
  certMode?: string | null; acmeCredential?: { provider?: string | null } | null;
  tlsTermination?: string | null; tlsTerminationActive?: string | null; certificateType?: string | null;
}
export interface InstanceCertScope {
  domains?: DomainCertMode[] | null;
  children?: Array<{ wafEnabled?: boolean | null; domains?: DomainCertMode[] | null }> | null;
}

/**
 * Lot C2 — a child's domain wished AND active at its Dispatcher (dispatcherTls/termination.ts
 * `fullyAtDispatcher`, repeated here to keep this module free of imports): the Master holds no
 * certificate for it, so it declares no resolver for it — an HTTP-01 resolver on the Master would
 * answer (and swallow) the Dispatcher's own HTTP-01 challenges.
 */
const masterKeeps = (child: { wafEnabled?: boolean | null }, d: DomainCertMode) =>
  !(d.tlsTermination === 'DISPATCHER' && (d.tlsTerminationActive ?? d.tlsTermination) === 'DISPATCHER' && d.certificateType !== 'NONE' && !child.wafEnabled);

export interface CertModeCounts { total: number; dnsWildcard: number; httpPerHost: number }

export function certModesInScope(instance: InstanceCertScope): CertModeCounts {
  const scope: DomainCertMode[] = [
    ...(instance.domains ?? []),
    ...(instance.children ?? []).flatMap(c => (c.domains ?? []).filter((d) => masterKeeps(c, d))),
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

// ---- Multi-provider L2: resolver per DNS provider ----

const isOvh = (provider?: string | null) => !provider || provider.toUpperCase() === 'OVH';

/** `letsencrypt` for OVH (legacy name, acme.json untouched); `letsencrypt-dns-<provider>` otherwise. */
export function dnsResolverName(provider?: string | null): string {
  return isOvh(provider) ? DNS_RESOLVER : `letsencrypt-dns-${provider!.toLowerCase()}`;
}
/** One storage per resolver (Traefik constraint): acme.json for OVH, acme-<provider>.json otherwise. */
export function dnsAcmeStorage(provider?: string | null): string {
  return isOvh(provider) ? DEFAULT_ACME_STORAGE : `/letsencrypt/acme-${provider!.toLowerCase()}.json`;
}
/** Effective emission provider of a domain: its own credential's (L3) or the hub's. */
export function emissionProviderOf(domain: DomainCertMode, hubProvider?: string | null): string {
  return (domain.acmeCredential?.provider ?? hubProvider ?? 'OVH').toUpperCase();
}
/** Providers needing a DNS-01 resolver on this instance: hub first, then the others in scope (sorted). */
export function dnsProvidersInScope(instance: InstanceCertScope, hubProvider?: string | null): string[] {
  const hub = (hubProvider ?? 'OVH').toUpperCase();
  const scope: DomainCertMode[] = [...(instance.domains ?? []), ...(instance.children ?? []).flatMap(c => c.domains ?? [])];
  const wildcard = scope.filter(d => d.certMode !== 'HTTP_PER_HOST');
  const others = new Set(wildcard.map(d => emissionProviderOf(d, hub)).filter(p => p !== hub));
  const needHub = wildcard.length === 0 || wildcard.some(d => emissionProviderOf(d, hub) === hub);
  return [...(needHub ? [hub] : []), ...[...others].sort()];
}

// ---- Lot A3: per-domain routing decisions ----

export type ResolverName = string;

/** HTTP_PER_HOST → `letsencrypt-http`; otherwise the DNS-01 resolver of the domain's emission provider. */
export function resolverForDomain(domain: DomainCertMode, hubProvider?: string | null): ResolverName {
  return domain.certMode === 'HTTP_PER_HOST' ? HTTP_RESOLVER : dnsResolverName(emissionProviderOf(domain, hubProvider));
}

export function isPerHostDomain(domain: DomainCertMode): boolean {
  return domain.certMode === 'HTTP_PER_HOST';
}

export interface PerHostTargets {
  /** Root first, then each concrete host of an active route, deduplicated, in route order. */
  hosts: string[];
  /** Routes whose subdomain is a wildcard (`*`, `*.api`): no host can be derived → no router, no cert. */
  skipped: string[];
}

/**
 * Hosts a per-host (HTTP-01) domain issues certificates for. Traefik derives the
 * certificate name from an explicit Host() rule, so only concrete hosts can be routed:
 * the root and every `sub.domain` of an active route. A wildcard route cannot be
 * served in this mode (assumed limitation of HTTP_PER_HOST).
 */
export function perHostTargets(domain: { name: string; routes?: Array<{ subdomain?: string | null; name?: string }> | null }): PerHostTargets {
  const hosts: string[] = [domain.name];
  const skipped: string[] = [];
  for (const route of domain.routes ?? []) {
    const sub = (route.subdomain ?? '@').trim();
    if (sub === '' || sub === '@') continue;
    if (sub.startsWith('*')) { skipped.push(route.name ?? sub); continue; }
    const host = `${sub}.${domain.name}`;
    if (!hosts.includes(host)) hosts.push(host);
  }
  return { hosts, skipped };
}
