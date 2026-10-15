// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Master Routing Generator
 * Generates routing configuration for Master instances that route
 * traffic to child Dispatcher instances based on domain assignments.
 */

import { generateWwwRedirect } from './wwwRedirectGenerator.js';
import { domainSlug as domainSlugOf } from './naming.js';
import { applyLanOnly, type LanOnlyPolicy } from './lanOnly.js';
import { HTTP_RESOLVER, isPerHostDomain, perHostTargets, resolverForDomain } from './acmeModes.js';
import { childTerminates, fullyAtDispatcher, preparingAtDispatcher } from './dispatcherTls/termination.js';
import { emitPassthroughDomain, emitChallengeHandover, customConfigHosts } from './dispatcherTls/masterPassthrough.js';
import type {
  DynamicConfigMutable,
} from './dynamicConfigGenerator.js';

/** Domain assigned to a child dispatcher */
interface ChildDomain {
  name: string;
  certificateType: string;
  forceHttps: boolean;
  wwwRedirect: string | null;
  wildcardSans: string[];
  disableLanOnly?: boolean;
  /** A3: DNS_WILDCARD (default) → root + wildcard routers; HTTP_PER_HOST → one router per known host. */
  certMode?: string | null;
  /** Lot 5: DISPATCHER → the Master passes the TLS stream through by SNI (dispatcherTls/). */
  tlsTermination?: string | null;
  routes: Array<{ id: string; name: string; subdomain?: string | null }>;
}

/** Per-child context shared by the per-domain emitters */
interface DomainEmitContext {
  childServiceName: string;
  httpEntryPoints: string[];
  httpsEntryPoints: string[];
  lanOnly?: LanOnlyPolicy;
  hubProvider?: string | null;
}

/** Child dispatcher instance */
interface ChildInstance {
  name: string;
  containerName: string;
  wafEnabled: boolean;
  wafContainerName: string | null;
  wafPort: number;
  domains: ChildDomain[];
  entryPoints: Array<{
    routingMode: string;
    port: number;
  }>;
}

/** Master instance with children and domains */
interface MasterInstance {
  role: string;
  children: ChildInstance[];
  [key: string]: unknown;
}

/**
 * Generate master-to-child routing configuration
 * @param config - The dynamic config object to mutate
 * @param instance - The master instance with children and their domains
 * @param entryPoints - HTTP / HTTPS entry point names
 * @param lanOnly - Split-DNS S3 policy: localZone domains get the lan-only middleware
 */
export function generateMasterRouting(
  config: DynamicConfigMutable,
  instance: MasterInstance,
  { httpEntryPoints, httpsEntryPoints }: { httpEntryPoints: string[]; httpsEntryPoints: string[] },
  lanOnly?: LanOnlyPolicy,
  /** L2: provider of the hub credential (settings.dnsProvider) — resolver of domains without their own credential. */
  hubProvider?: string | null
): void {
  if (instance.role !== 'MASTER' || !instance.children || instance.children.length === 0) {
    return;
  }

  // lot 5: a passthrough wildcard must not capture another domain declared under it
  const scopeNames: string[] = [...((instance.domains as Array<{ name: string }> | undefined) ?? []), ...instance.children.flatMap(c => c.domains || [])].map(d => d.name)
    .concat(customConfigHosts((instance as { customConfig?: string | null }).customConfig)); // lot C2: custom.yml hosts carved out too

  for (const child of instance.children) {
    // Get domains assigned to this child
    const childDomains: ChildDomain[] = child.domains || [];

    // Skip children with no domains assigned
    if (childDomains.length === 0) {
      console.warn(`[TraefikService] Child ${child.name} has no domains assigned, skipping`);
      continue;
    }

    // Determine child's internal HTTP port (from entry points or fallback to 80)
    const childHttpEntryPoint = child.entryPoints?.find(ep => ep.routingMode === 'HTTP');
    const childInternalPort: number = childHttpEntryPoint?.port || 80;

    // Brique 4 — the WAF per domain: a DIRECT service to the dispatcher for every domain without WAF, and a service
    // through the dispatcher's WAF container (NGINX + ModSecurity, one block per domain) for the domains with it on.
    // A domain with the WAF off never crosses the WAF; the container is there iff one of its domains wants it.
    const childServiceName: string = `service-dispatcher-${child.containerName}`;
    const directService = { loadBalancer: { servers: [{ url: `http://${child.containerName}:${childInternalPort}` }], passHostHeader: true } }; // forward Host; no healthCheck (/ping is on the API port)
    config.http.services[childServiceName] = directService;
    const wafServiceName: string | null = child.wafEnabled && child.wafContainerName ? `${childServiceName}-waf` : null;
    if (wafServiceName) {
      config.http.services[wafServiceName] = { loadBalancer: { servers: [{ url: `http://${child.wafContainerName}:${child.wafPort || 8080}` }], passHostHeader: true } };
    }

    // Create routes for each domain assigned to this child
    for (const domain of childDomains) {
      // Skip domains without any enabled routes - no point routing to empty dispatcher
      const hasRoutes: boolean = !!(domain.routes && domain.routes.length > 0);
      if (!hasRoutes) {
        console.warn(`[TraefikService] Domain ${domain.name} has no enabled routes, skipping Master route`);
        continue;
      }

      const viaWaf = !!wafServiceName && !!(domain as { wafEnabled?: boolean }).wafEnabled;
      const ctx: DomainEmitContext = { childServiceName: viaWaf ? wafServiceName as string : childServiceName, httpEntryPoints, httpsEntryPoints, lanOnly, hubProvider };
      // lot 5 + C2: passthrough while TLS ends at the Dispatcher; the Master's own routers while it still (or again) terminates
      if (childTerminates(child, domain)) emitPassthroughDomain(config, domain, child, { ...ctx, scopeNames, withHttp: domain.tlsTermination === 'DISPATCHER' });
      if (fullyAtDispatcher(child, domain)) continue;
      if (preparingAtDispatcher(child, domain) && (domain as { dispatcherCustody?: string | null }).dispatcherCustody !== 'CENTRAL') emitChallengeHandover(config, domain, { ...ctx, scopeNames });
      // A3: the domain's certMode decides HOW the Master issues its certificates.
      if (isPerHostDomain(domain)) emitPerHostDomain(config, domain, ctx);
      else emitWildcardDomain(config, domain, ctx);
    }
  }
}

/**
 * DNS_WILDCARD (default, unchanged behaviour): root + anchored-regexp routers sharing
 * ONE wildcard certificate (main + *.domain + wildcardSans) on the DNS-01 resolver.
 */
function emitWildcardDomain(config: DynamicConfigMutable, domain: ChildDomain, { childServiceName, httpEntryPoints, httpsEntryPoints, lanOnly, hubProvider }: DomainEmitContext): void {
  const domainSlug: string = domainSlugOf(domain.name);

  // Let's Encrypt wildcard covering root + all subdomains (+ wildcardSans for deeper levels)
  const tlsConfig: Record<string, unknown> = {
    certResolver: resolverForDomain(domain, hubProvider),
    domains: [{
      main: domain.name,
      sans: [
        `*.${domain.name}`,
        ...(domain.wildcardSans || [])
      ]
    }]
  };

  // Route for root domain
  const rootRouterName: string = `router-${domainSlug}-root`;
  config.http.routers[rootRouterName] = {
    rule: `Host(\`${domain.name}\`)`,
    service: childServiceName,
    entryPoints: httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'],
    priority: 1
  };
  // Add TLS for HTTPS
  if (httpsEntryPoints.length > 0) {
    config.http.routers[rootRouterName].tls = tlsConfig;
  }

  // Route for all subdomains (Traefik v3 regex syntax)
  // Priority -10 so Docker provider routes (auto-discovered) take precedence
  const subRouterName: string = `router-${domainSlug}-wildcard`;
  const escapedDomain: string = domain.name.replace(/\./g, '[.]');
  config.http.routers[subRouterName] = {
    rule: `HostRegexp(\`^[a-z0-9.-]+[.]${escapedDomain}$\`)`, // anchored
    service: childServiceName,
    entryPoints: httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'],
    priority: -10
  };
  if (httpsEntryPoints.length > 0) {
    config.http.routers[subRouterName].tls = tlsConfig;
  }
  // Split-DNS S3: LAN-only content routers (the http→https redirects below leak nothing)
  applyLanOnly(config.http, rootRouterName, domain, lanOnly);
  applyLanOnly(config.http, subRouterName, domain, lanOnly);

  // HTTP to HTTPS redirect routers (on web/HTTP entrypoint) - only if forceHttps is enabled
  // IMPORTANT: Exclude ACME challenge path to allow Let's Encrypt HTTP-01 validation
  if (httpEntryPoints.length > 0 && domain.forceHttps !== false) {
    const acmeExclusion: string = ' && !PathPrefix(`/.well-known/acme-challenge/`)';

    // Redirect root domain
    config.http.routers[`redirect-${domainSlug}-root`] = {
      rule: `Host(\`${domain.name}\`)${acmeExclusion}`,
      entryPoints: httpEntryPoints,
      middlewares: ['redirect-to-https'],
      service: childServiceName,
      priority: 1
    };
    // Redirect subdomains (Traefik v3 regex syntax)
    // Priority -10 so Docker provider routes (auto-discovered) take precedence
    config.http.routers[`redirect-${domainSlug}-wildcard`] = {
      rule: `HostRegexp(\`^[a-z0-9.-]+[.]${escapedDomain}$\`)${acmeExclusion}`, // anchored
      entryPoints: httpEntryPoints,
      middlewares: ['redirect-to-https'],
      service: childServiceName,
      priority: -10
    };
  }

  // Generate WWW redirect for this domain (Master mode)
  generateWwwRedirect(config, domain, httpEntryPoints, httpsEntryPoints, childServiceName, hubProvider);
}

/**
 * HTTP_PER_HOST (A3): no wildcard at all. One router per KNOWN host — the root and
 * each concrete sub-domain of an active route — with an explicit Host() rule and no
 * tls.domains, so Traefik derives one certificate per host on the HTTP-01 resolver.
 * A regexp router is impossible here (no name to derive), so a wildcard route or a
 * sub-domain without a route simply has no router and no certificate.
 */
function emitPerHostDomain(config: DynamicConfigMutable, domain: ChildDomain, { childServiceName, httpEntryPoints, httpsEntryPoints, lanOnly, hubProvider }: DomainEmitContext): void {
  const domainSlug: string = domainSlugOf(domain.name);
  const { hosts, skipped } = perHostTargets(domain);
  for (const name of skipped) {
    console.warn(`[TraefikService] ${domain.name} (HTTP_PER_HOST): route "${name}" has a wildcard subdomain — no host to issue a certificate for, skipped`);
  }
  const tlsConfig: Record<string, unknown> = { certResolver: HTTP_RESOLVER };
  const acmeExclusion: string = ' && !PathPrefix(`/.well-known/acme-challenge/`)';

  for (const host of hosts) {
    const suffix: string = host === domain.name ? 'root' : `host-${domainSlugOf(host.slice(0, host.length - domain.name.length - 1))}`;
    const routerName: string = `router-${domainSlug}-${suffix}`;
    config.http.routers[routerName] = {
      rule: `Host(\`${host}\`)`,
      service: childServiceName,
      entryPoints: httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'],
      priority: 1
    };
    if (httpsEntryPoints.length > 0) {
      config.http.routers[routerName].tls = tlsConfig;
    }
    applyLanOnly(config.http, routerName, domain, lanOnly);

    // http → https redirect for this host (ACME HTTP-01 path excluded)
    if (httpEntryPoints.length > 0 && domain.forceHttps !== false) {
      config.http.routers[`redirect-${domainSlug}-${suffix}`] = {
        rule: `Host(\`${host}\`)${acmeExclusion}`,
        entryPoints: httpEntryPoints,
        middlewares: ['redirect-to-https'],
        service: childServiceName,
        priority: 1
      };
    }
  }

  generateWwwRedirect(config, domain, httpEntryPoints, httpsEntryPoints, childServiceName, hubProvider);
}
