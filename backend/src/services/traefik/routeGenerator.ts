// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Route Generator
 * Generates HTTP, TCP, and UDP route configurations
 * for domains assigned to a Traefik instance.
 *
 * Delegates to:
 * - tcpUdpRouteGenerator.ts for TCP/UDP routes
 * - httpRouteHelpers.ts for middleware and service config building
 */

import type { EntryPointSets, DynamicConfigMutable } from './dynamicConfigGenerator.js';
import { plainBehindMaster, terminatesAtDispatcher, httpsEntryPointsFor, dispatcherRouterTls } from './dispatcherTls/termination.js';
import { generateTcpRoute, generateUdpRoute } from './tcpUdpRouteGenerator.js';
import { buildRouteMiddlewares, buildServiceConfig } from './httpRouteHelpers.js';
import { applyLanOnly, applyLanOnlyTcp, type LanOnlyPolicy } from './lanOnly.js';
import { emitHostPassthrough } from './hostPassthrough.js';
import { DNS_RESOLVER, resolverForDomain } from './acmeModes.js';
import { CATCH_ALL_PRIORITY } from './errorPagesConfig.js';
import { verifyTransport, type VerifyService } from './backendVerify.js';

/** Lot C4: a content router always outranks the error-page catch-all (a stored -1000 tied with it). */
const contentPriority = (p: number | null | undefined): number => Math.max(p || 0, CATCH_ALL_PRIORITY + 1);

/**
 * Defense-in-depth for Traefik rule construction. Every dynamic value spliced
 * into a rule sits inside a backtick-quoted matcher, e.g. PathPrefix(`…`). A
 * backtick in the value would close that quote and let the remainder inject
 * arbitrary matchers (routing hijack). Schema validation (schemas/common.ts) is
 * the first line of defense; this is the last: if a backtick ever reaches here
 * (e.g. a future validation regression), refuse to emit the rule rather than
 * produce an injectable config.
 */
function assertRuleSafe(value: string, field: string): string {
  if (value.includes('`')) {
    throw new Error(
      `[routeGenerator] refusing to build Traefik rule: ${field} contains a backtick (possible rule injection)`
    );
  }
  return value;
}

/** Route with full relations from Prisma (including optional linked service) */
interface RouteWithService {
  id: string;
  name: string;
  type: string;
  subdomain: string;
  pathPrefix: string | null;
  serviceUrl: string;
  tlsEnabled: boolean;
  /** Branded error page for ALL errors (4xx included) — websites only (errorPagesConfig.ts). */
  brandAllErrors?: boolean;
  certResolver: string | null;
  priority: number;
  stripPrefix: boolean;
  passHostHeader: boolean;
  websocket: boolean;
  responseTimeout: number;
  middlewares: string[];
  customHeaders: Record<string, string> | null;
  ipWhitelist: string[];
  basicAuth: string | null;
  service: {
    backends: Array<{
      port: number;
      protocol: string;
      weight: number | null;
      backend: { host: string };
    }>;
    lbStrategy: string;
    lbPassHostHeader: boolean;
    lbStickySessions: boolean;
    lbCookieName: string | null;
    lbHealthCheck: boolean;
    lbHealthPath: string | null;
    lbHealthInterval: string;
    lbHealthTimeout: string;
    healthCheckMethod?: string;
    archivedAt?: Date | string | null;
  } | null;
}

/** Domain containing routes */
interface DomainWithRoutes {
  name: string;
  certificateType: string;
  /** Default true (Prisma). Only master routing honoured it before. */
  forceHttps?: boolean;
  /** A3: picks the resolver (letsencrypt / letsencrypt-http); the cert is derived from Host() either way. */
  certMode?: string | null;
  routes: RouteWithService[];
}

/** Instance for route generation */
interface InstanceForRoutes {
  role: string;
  parentId: string | null;
  domains: DomainWithRoutes[];
  entryPoints: Array<{
    name: string;
    routingMode: string;
  }>;
}

/**
 * Generate domain routes (HTTP, TCP, UDP)
 * @param config - The dynamic config object to mutate
 * @param instance - The Traefik instance with domains and routes
 * @param entryPointSets - { httpEntryPoints, httpsEntryPoints, tcpEntryPoints, udpEntryPoints }
 */
/** Cross-cutting inputs of route generation. */
export interface RouteGenOptions {
  /** Middleware presets by name (MiddlewarePreset.config); referenced ones are emitted. */
  middlewarePresets?: Record<string, Record<string, unknown>>;
  /** Split-DNS S3: lan-only policy for localZone domains. */
  lanOnly?: LanOnlyPolicy;
  /** L2: provider of the hub credential — resolver of domains without their own credential. */
  hubProvider?: string | null;
  /** OUT: HTTP routers of the routes that opted in to « brand all errors » (errorPagesConfig.ts). */
  brandAllRouters?: string[];
}

export function generateDomainRoutes(
  config: DynamicConfigMutable,
  instance: InstanceForRoutes,
  entryPointSets: EntryPointSets,
  options: RouteGenOptions = {}
): void {
  const { tcpEntryPoints, udpEntryPoints } = entryPointSets;
  // A UDP router has no rule: one route per UDP entrypoint, in order.
  let udpIndex = 0;

  for (const domain of instance.domains) {
    for (const route of domain.routes) {
      // Safety net (the DB query already filters): a route without a live service is
      // a ghost of a deleted/archived service — never route it to a dead target.
      if (!route.service || route.service.archivedAt) {
        console.warn(`[Config] Route "${route.name}" (${domain.name}) has no live service — skipped`);
        continue;
      }
      const slug: string = route.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const uniqueSuffix: string = route.id.slice(0, 8);
      const routerName: string = `router-${slug}-${uniqueSuffix}`;
      const serviceName: string = `service-${slug}-${uniqueSuffix}`;

      if (route.type === 'TCP') {
        const emitted = generateTcpRoute(
          config, routerName, serviceName, domain.name,
          route.subdomain, route.serviceUrl, route.tlsEnabled, tcpEntryPoints
        );
        // Lan-only L4 fix: the TLS passthrough to the backend of a LAN-only domain is filtered like its HTTP routers
        if (emitted && route.tlsEnabled) applyLanOnlyTcp(config.tcp, routerName, domain, options.lanOnly);
      } else if (route.type === 'UDP') {
        const entryPoint = udpEntryPoints[udpIndex++] ?? null;
        generateUdpRoute(config, routerName, serviceName, route.serviceUrl, entryPoint);
      } else {
        generateHttpRoute(config, route, domain, instance, routerName, serviceName, entryPointSets, options);
        if (route.brandAllErrors) options.brandAllRouters?.push(routerName);
        // lot passthrough P3: ON TOP (additive) — the backend ends the host's public TLS where this instance terminates
        emitHostPassthrough(config, instance as never, domain as never, route as never, { routerName, serviceName, httpsEntryPoints: entryPointSets.httpsEntryPoints, lanOnly: options.lanOnly });
      }
    }
  }
}

/**
 * Generate an HTTP/HTTPS route configuration
 */
function generateHttpRoute(
  config: DynamicConfigMutable,
  route: RouteWithService,
  domain: DomainWithRoutes,
  instance: InstanceForRoutes,
  routerName: string,
  serviceName: string,
  entryPointSets: EntryPointSets,
  { middlewarePresets = {}, lanOnly, hubProvider }: RouteGenOptions = {}
): void {
  const { httpEntryPoints, httpsEntryPoints } = entryPointSets;

  const safeDomain: string = assertRuleSafe(domain.name, 'domain.name');
  let rule: string = '';
  if (route.subdomain === '@') {
    rule = `Host(\`${safeDomain}\`)`;
  } else if (route.subdomain === '*') {
    const escapedDomainName: string = safeDomain.replace(/\./g, '[.]');
    rule = `HostRegexp(\`^[a-z0-9.-]+[.]${escapedDomainName}$\`)`; // anchored: v3 does not anchor
  } else if (route.subdomain.startsWith('*.')) {
    // Dotted wildcard (`*.api`): one label under the given suffix. Was rendered
    // as a literal Host(`*.api.…`) that never matched.
    const suffix: string = assertRuleSafe(route.subdomain.slice(2), 'subdomain').replace(/\./g, '[.]');
    const escapedDomainName: string = safeDomain.replace(/\./g, '[.]');
    rule = `HostRegexp(\`^[a-z0-9-]+[.]${suffix}[.]${escapedDomainName}$\`)`;
  } else {
    rule = `Host(\`${assertRuleSafe(route.subdomain, 'subdomain')}.${safeDomain}\`)`;
  }

  if (route.pathPrefix) {
    rule += ` && PathPrefix(\`${assertRuleSafe(route.pathPrefix, 'pathPrefix')}\`)`;
  }

  // Internal dispatchers receive HTTP from Master (TLS already terminated) — unless the domain
  // ends its TLS on this dispatcher (lot 5: its own :443, see dispatcherTls/)
  const isInternalDispatcher: boolean = plainBehindMaster(instance, domain);
  const useTls: boolean = route.tlsEnabled && !isInternalDispatcher;
  const tlsEntryPoints: string[] = httpsEntryPointsFor(instance, domain, httpsEntryPoints);

  config.http.routers[routerName] = {
    rule,
    service: serviceName,
    entryPoints: isInternalDispatcher
      ? (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])
      : (useTls
        ? (tlsEntryPoints.length > 0 ? tlsEntryPoints : ['websecure'])
        : (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])),
    priority: contentPriority(route.priority)
  };

  // Add TLS config (not for internal dispatchers - Master handles TLS)
  if (useTls) {
    if (domain.certificateType === 'NONE') {
      // No TLS configured — skip
      console.warn(`[Config] Route "${route.name}": domain "${domain.name}" has no certificate type, TLS disabled`);
    } else if (terminatesAtDispatcher(instance, domain)) {
      config.http.routers[routerName].tls = dispatcherRouterTls(domain); // lot 5: the Dispatcher's resolver / CD's files
    } else if (!route.certResolver || route.certResolver === DNS_RESOLVER) {
      // Let's Encrypt — resolver chosen by the domain's certMode (A3); the route's
      // legacy `letsencrypt` value is the "default" marker, not a resolver choice.
      config.http.routers[routerName].tls = { certResolver: resolverForDomain(domain, hubProvider) };
    } else {
      // Only `letsencrypt` exists in the static config: an unknown resolver
      // would fail TLS on the router. Emit TLS without resolver (default cert).
      console.warn(`[Config] Route "${route.name}": unknown certResolver "${route.certResolver}" ignored (only letsencrypt is configured)`);
      config.http.routers[routerName].tls = {};
    }
  }

  // Lot C2 — a handover in progress: the Master still sends this domain as plain HTTP (the router
  // above) while this Dispatcher already ends its TLS on its own :443 (gets / serves its certificate).
  const handoverTls = isInternalDispatcher && route.tlsEnabled && domain.certificateType !== 'NONE' && terminatesAtDispatcher(instance, domain);
  if (handoverTls) config.http.routers[`${routerName}-tls`] = { rule, service: serviceName, entryPoints: tlsEntryPoints, priority: contentPriority(route.priority), tls: dispatcherRouterTls(domain) };

  // Build and attach middlewares (the same to the handover's TLS router)
  const routeMiddlewares = buildRouteMiddlewares(config.http, route, routerName, middlewarePresets);
  for (const name of [routerName, ...(handoverTls ? [`${routerName}-tls`] : [])]) {
    if (routeMiddlewares.length > 0) config.http.routers[name].middlewares = [...routeMiddlewares];
    // Split-DNS S3: LAN-only domain → shared lan-only ipAllowList, appended last
    applyLanOnly(config.http, name, domain, lanOnly);
  }

  // Build and attach service config
  config.http.services[serviceName] = buildServiceConfig(route);
  // Track 2 brique 3: the service's strict transport (serverName + inline trust anchor), once per service
  const strict = route.service ? verifyTransport(route.service as unknown as VerifyService) : null;
  if (strict) config.http.serversTransports = { ...config.http.serversTransports, [strict.name]: strict.def };

  // http → https redirect. Only master routing emitted one, so on a standalone
  // dispatcher (or a master's own domain) http://<host> answered 404. Same rule
  // and priority as the content router, on the HTTP entrypoints, with the ACME
  // HTTP-01 challenge excluded. Opt-out: forceHttps=false.
  if (useTls && domain.forceHttps !== false && httpEntryPoints.length > 0) {
    const acmeExclusion: string = ' && !PathPrefix(`/.well-known/acme-challenge/`)';
    config.http.routers[`redirect-${routerName}`] = {
      rule: `${rule}${acmeExclusion}`,
      service: serviceName,
      entryPoints: httpEntryPoints,
      middlewares: ['redirect-to-https'],
      priority: contentPriority(route.priority)
    };
  }
}
