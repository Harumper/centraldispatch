/**
 * Dynamic Config Generator
 * Generates the Traefik dynamic configuration (dynamic.yml)
 * including HTTP/TCP/UDP routers, services, middlewares, and TLS certificates.
 */

import { generateMasterRouting } from './masterRoutingGenerator.js';
import { generateDomainRoutes } from './routeGenerator.js';
import { generateWwwRedirect } from './wwwRedirectGenerator.js';
import type { LanOnlyPolicy } from './lanOnly.js';

/** Traefik router configuration */
export interface TraefikRouterConfig {
  rule: string;
  service: string;
  entryPoints: string[];
  priority?: number;
  tls?: Record<string, unknown>;
  middlewares?: string[];
  [key: string]: unknown;
}

/** Traefik service configuration */
export interface TraefikServiceConfig {
  loadBalancer: {
    servers: Array<{ url?: string; address?: string; weight?: number }>;
    passHostHeader?: boolean;
    sticky?: Record<string, unknown>;
    healthCheck?: Record<string, unknown>;
    responseForwarding?: Record<string, unknown>;
    serversTransport?: string;
  };
}

/** Name of the shared serversTransport that disables backend cert verification. */
export const INSECURE_TRANSPORT_NAME = 'insecure-skip-verify';

/** Traefik middleware configuration */
export type TraefikMiddlewareConfig = Record<string, unknown>;

/** Traefik TCP router configuration */
export interface TraefikTcpRouterConfig {
  rule: string;
  service: string;
  entryPoints: string[];
  tls?: { passthrough: boolean };
}

/** Traefik TCP/UDP service configuration */
export interface TraefikTcpUdpServiceConfig {
  loadBalancer: {
    servers: Array<{ address: string }>;
  };
}

/** Traefik UDP router configuration */
export interface TraefikUdpRouterConfig {
  service: string;
  entryPoints: string[];
}

/** Domain with routes and local certificate info */
interface DomainForDynamicConfig {
  name: string;
  certificateType: string;
  wwwRedirect: string | null;
  forceHttps: boolean;
  wildcardSans: string[];
  localCertificate: {
    certPath: string;
    keyPath: string;
  } | null;
  routes: Array<{
    id: string;
    name: string;
    [key: string]: unknown;
  }>;
}

/** Instance with full relations for dynamic config generation */
interface InstanceForDynamicConfig {
  role: string;
  parentId: string | null;
  domains: DomainForDynamicConfig[];
  children: ChildInstance[];
  entryPoints: Array<{
    name: string;
    port: number;
    transport: string;
    routingMode: string;
  }>;
  [key: string]: unknown;
}

/** Domain on a child dispatcher (may not include localCertificate) */
interface ChildDomainConfig {
  name: string;
  certificateType: string;
  wwwRedirect: string | null;
  forceHttps: boolean;
  wildcardSans: string[];
  localCertificate?: {
    certPath: string;
    keyPath: string;
  } | null;
  routes: Array<{
    id: string;
    name: string;
    [key: string]: unknown;
  }>;
}

/** Child instance referenced by master */
interface ChildInstance {
  name: string;
  containerName: string;
  wafEnabled: boolean;
  wafContainerName: string | null;
  wafPort: number;
  domains: ChildDomainConfig[];
  entryPoints: Array<{
    routingMode: string;
    port: number;
  }>;
}

/** Context passed to dynamic config generation */
interface DynamicConfigContext {
  globalSettings: Record<string, unknown> | null;
  /** Middleware presets by name (MiddlewarePreset.config); referenced ones are emitted. */
  middlewarePresets?: Record<string, Record<string, unknown>>;
  /** Split-DNS S3: lan-only ipAllowList policy (localZone domains). Absent = no lan-only. */
  lanOnly?: LanOnlyPolicy;
}

/** Mutable dynamic config structure used internally */
export interface DynamicConfigMutable {
  http: {
    routers: Record<string, TraefikRouterConfig>;
    services: Record<string, TraefikServiceConfig>;
    middlewares: Record<string, TraefikMiddlewareConfig>;
    serversTransports?: Record<string, { insecureSkipVerify?: boolean }>;
  };
  tcp: {
    routers: Record<string, TraefikTcpRouterConfig>;
    services: Record<string, TraefikTcpUdpServiceConfig>;
  };
  udp: {
    routers: Record<string, TraefikUdpRouterConfig>;
    services: Record<string, TraefikTcpUdpServiceConfig>;
  };
  tls: {
    certificates: Array<{ certFile: string; keyFile: string }>;
  };
  [key: string]: unknown;
}

/** Entry point sets grouped by routing mode */
export interface EntryPointSets {
  httpEntryPoints: string[];
  httpsEntryPoints: string[];
  tcpEntryPoints: string[];
  udpEntryPoints: string[];
}

/**
 * Normalize certificate path from storage path to Traefik container path
 * Storage uses /app/certs/... but Traefik container mounts to /certs/...
 */
export function normalizeCertPath(certPath: string | null | undefined): string | null | undefined {
  if (!certPath) return certPath;
  // Replace /app/certs/ with /certs/ (container mount point)
  return certPath.replace(/^\/app\/certs\//, '/certs/');
}

/**
 * Generate the dynamic Traefik configuration
 * @param instance - The Traefik instance with domains, routes, children, entryPoints, etc.
 * @param context - { globalSettings }
 * @returns The dynamic config object
 */
export function generateDynamicConfig(instance: InstanceForDynamicConfig, context: DynamicConfigContext): Record<string, unknown> {
  const config: DynamicConfigMutable = {
    http: {
      routers: {},
      services: {},
      middlewares: {
        'secure-headers': {
          headers: {
            frameDeny: true,
            sslRedirect: true,
            browserXssFilter: true,
            contentTypeNosniff: true,
            stsIncludeSubdomains: true,
            stsPreload: true,
            stsSeconds: 31536000
          }
        },
        'redirect-to-https': {
          redirectScheme: {
            scheme: 'https',
            permanent: true
          }
        }
      }
    },
    tcp: {
      routers: {},
      services: {}
    },
    udp: {
      routers: {},
      services: {}
    },
    tls: {
      certificates: []
    }
  };

  // Collect mkcert certificates for TLS section with normalized paths
  const mkcertDomains = instance.domains.filter(
    (d: DomainForDynamicConfig) => d.certificateType === 'MKCERT' && d.localCertificate
  );

  for (const domain of mkcertDomains) {
    const certFile: string | null | undefined = normalizeCertPath(domain.localCertificate!.certPath);
    const keyFile: string | null | undefined = normalizeCertPath(domain.localCertificate!.keyPath);

    if (certFile && keyFile) {
      config.tls.certificates.push({
        certFile,
        keyFile
      });
    } else {
      console.warn(`[TraefikService] Missing cert/key path for domain ${domain.name}`);
    }
  }

  // Get entry points by routing mode for easier lookup
  // Note: Empty array is truthy, so we need explicit length check for fallback
  let httpEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'HTTP')
    .map(ep => ep.name) || [];
  if (httpEntryPoints.length === 0) httpEntryPoints = ['web'];

  // An internal dispatcher terminates no TLS: the Master decrypts and forwards
  // plain HTTP, and its static config has no websecure entrypoint nor ACME
  // resolver (see staticConfigGenerator / isAcmeEmitter). It therefore gets NO
  // https entrypoints here (DB rows included) — the `websecure` fallback used to
  // give every dispatcher a www-redirect router on a nonexistent entrypoint.
  const isInternalDispatcher: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;
  let httpsEntryPoints: string[] = isInternalDispatcher
    ? []
    : instance.entryPoints?.filter(ep => ep.routingMode === 'HTTPS').map(ep => ep.name) || [];
  if (httpsEntryPoints.length === 0 && !isInternalDispatcher) httpsEntryPoints = ['websecure'];
  const tcpEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'TCP_PASSTHROUGH')
    .map(ep => ep.name) || [];
  const udpEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'UDP_PASSTHROUGH')
    .map(ep => ep.name) || [];

  // If this is a master, route to children based on their domains
  generateMasterRouting(config, instance, { httpEntryPoints, httpsEntryPoints }, context.lanOnly);

  // Generate routes for domains
  const entryPointSets: EntryPointSets = { httpEntryPoints, httpsEntryPoints, tcpEntryPoints, udpEntryPoints };
  generateDomainRoutes(config, instance as unknown as Parameters<typeof generateDomainRoutes>[1], entryPointSets, {
    middlewarePresets: context.middlewarePresets ?? {}, lanOnly: context.lanOnly,
  });

  // Generate WWW redirects for direct domains (one per domain)
  for (const domain of instance.domains) {
    const isMkcert: boolean = domain.certificateType === 'MKCERT';
    const firstRoute = domain.routes[0];
    const serviceName: string | null = firstRoute
      ? `service-${firstRoute.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${firstRoute.id.slice(0, 8)}`
      : null;
    generateWwwRedirect(config, domain, httpEntryPoints, httpsEntryPoints, serviceName, isMkcert);
  }

  // If any service references the shared insecure transport, define it once.
  const usesInsecureTransport = Object.values(config.http.services).some(
    s => s.loadBalancer.serversTransport === INSECURE_TRANSPORT_NAME
  );
  if (usesInsecureTransport) {
    config.http.serversTransports = {
      [INSECURE_TRANSPORT_NAME]: { insecureSkipVerify: true },
    };
  }

  // Clean up empty sections (Traefik v3 doesn't accept empty definitions)
  cleanupEmptySections(config);

  return config;
}

/**
 * Remove empty sections from the config object
 * Traefik v3 doesn't accept empty definitions
 */
function cleanupEmptySections(config: DynamicConfigMutable): void {
  const httpSection = config.http as Partial<DynamicConfigMutable['http']>;
  if (Object.keys(config.http.routers).length === 0) {
    delete httpSection.routers;
  }
  if (Object.keys(config.http.services).length === 0) {
    delete httpSection.services;
  }
  if (Object.keys(config.http.middlewares).length === 0) {
    delete httpSection.middlewares;
  }
  // Remove http section entirely if empty
  const configPartial = config as Partial<DynamicConfigMutable>;
  if (Object.keys(config.http).length === 0) {
    delete configPartial.http;
  }
  // Clean up TCP section - check both routers and services
  if (Object.keys(config.tcp.routers).length === 0 && Object.keys(config.tcp.services).length === 0) {
    delete configPartial.tcp;
  } else {
    // Remove empty sub-sections
    const tcpSection = config.tcp as Partial<DynamicConfigMutable['tcp']>;
    if (Object.keys(config.tcp.routers).length === 0) delete tcpSection.routers;
    if (Object.keys(config.tcp.services).length === 0) delete tcpSection.services;
  }
  // Clean up UDP section - check both routers and services
  if (Object.keys(config.udp.routers).length === 0 && Object.keys(config.udp.services).length === 0) {
    delete configPartial.udp;
  } else {
    const udpSection = config.udp as Partial<DynamicConfigMutable['udp']>;
    if (Object.keys(config.udp.routers).length === 0) delete udpSection.routers;
    if (Object.keys(config.udp.services).length === 0) delete udpSection.services;
  }
  if (config.tls.certificates.length === 0) {
    delete configPartial.tls;
  }
}
