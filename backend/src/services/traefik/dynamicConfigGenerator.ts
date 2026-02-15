/**
 * Dynamic Config Generator
 * Generates the Traefik dynamic configuration (dynamic.yml)
 * including HTTP/TCP/UDP routers, services, middlewares, and TLS certificates.
 */

import { generateMasterRouting } from './masterRoutingGenerator.js';
import { generateDomainRoutes } from './routeGenerator.js';
import { generateWwwRedirect } from './wwwRedirectGenerator.js';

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
    name: string;
    [key: string]: any;
  }>;
}

/** Instance with full relations for dynamic config generation */
interface InstanceForDynamicConfig {
  role: string;
  parentId: string | null;
  domains: DomainForDynamicConfig[];
  children: any[];
  entryPoints: Array<{
    name: string;
    port: number;
    transport: string;
    routingMode: string;
  }>;
  [key: string]: any;
}

/** Context passed to dynamic config generation */
interface DynamicConfigContext {
  globalSettings: Record<string, any> | null;
}

/** Mutable dynamic config structure used internally */
interface DynamicConfigMutable {
  http: {
    routers: Record<string, any>;
    services: Record<string, any>;
    middlewares: Record<string, any>;
  };
  tcp: {
    routers: Record<string, any>;
    services: Record<string, any>;
  };
  udp: {
    routers: Record<string, any>;
    services: Record<string, any>;
  };
  tls: {
    certificates: Array<{ certFile: string; keyFile: string }>;
  };
  [key: string]: any;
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

/** Parsed service address */
interface ParsedServiceAddress {
  host: string;
  port: number;
  address: string;
}

/**
 * Parse TCP/UDP service URL and extract host:port
 * Returns { host, port, address } or null if invalid
 */
export function parseServiceAddress(serviceUrl: string | null | undefined, protocol: string = 'tcp'): ParsedServiceAddress | null {
  if (!serviceUrl) return null;

  // Try to match protocol://host:port or just host:port
  const urlMatch = serviceUrl.match(/(?:(?:tcp|udp|http|https):\/\/)?([^:\/\s]+):(\d+)/);
  if (!urlMatch) {
    console.warn(`[TraefikService] Invalid service URL format: ${serviceUrl}`);
    return null;
  }

  const host: string = urlMatch[1];
  const port: number = parseInt(urlMatch[2], 10);

  if (isNaN(port) || port < 1 || port > 65535) {
    console.warn(`[TraefikService] Invalid port in URL: ${serviceUrl}`);
    return null;
  }

  return { host, port, address: `${host}:${port}` };
}

/**
 * Generate the dynamic Traefik configuration
 * @param instance - The Traefik instance with domains, routes, children, entryPoints, etc.
 * @param context - { globalSettings }
 * @returns The dynamic config object
 */
export function generateDynamicConfig(instance: InstanceForDynamicConfig, context: DynamicConfigContext): Record<string, any> {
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

  let httpsEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'HTTPS')
    .map(ep => ep.name) || [];
  if (httpsEntryPoints.length === 0) httpsEntryPoints = ['websecure'];
  const tcpEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'TCP_PASSTHROUGH')
    .map(ep => ep.name) || [];
  const udpEntryPoints: string[] = instance.entryPoints
    ?.filter(ep => ep.routingMode === 'UDP_PASSTHROUGH')
    .map(ep => ep.name) || [];

  // If this is a master, route to children based on their domains
  generateMasterRouting(config, instance, httpEntryPoints, httpsEntryPoints);

  // Generate routes for domains
  const entryPointSets: EntryPointSets = { httpEntryPoints, httpsEntryPoints, tcpEntryPoints, udpEntryPoints };
  generateDomainRoutes(config, instance, entryPointSets);

  // Generate WWW redirects for direct domains (one per domain)
  for (const domain of instance.domains) {
    const isMkcert: boolean = domain.certificateType === 'MKCERT';
    const serviceName: string | null = domain.routes.length > 0
      ? `service-${domain.routes[0].name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`
      : null;
    generateWwwRedirect(config, domain, httpEntryPoints, httpsEntryPoints, serviceName, isMkcert);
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
  if (Object.keys(config.http.routers).length === 0) {
    delete (config.http as any).routers;
  }
  if (Object.keys(config.http.services).length === 0) {
    delete (config.http as any).services;
  }
  if (Object.keys(config.http.middlewares).length === 0) {
    delete (config.http as any).middlewares;
  }
  // Remove http section entirely if empty
  if (Object.keys(config.http).length === 0) {
    delete (config as any).http;
  }
  // Clean up TCP section - check both routers and services
  if (Object.keys(config.tcp.routers).length === 0 && Object.keys(config.tcp.services).length === 0) {
    delete (config as any).tcp;
  } else {
    // Remove empty sub-sections
    if (Object.keys(config.tcp.routers).length === 0) delete (config.tcp as any).routers;
    if (Object.keys(config.tcp.services).length === 0) delete (config.tcp as any).services;
  }
  // Clean up UDP section - check both routers and services
  if (Object.keys(config.udp.routers).length === 0 && Object.keys(config.udp.services).length === 0) {
    delete (config as any).udp;
  } else {
    if (Object.keys(config.udp.routers).length === 0) delete (config.udp as any).routers;
    if (Object.keys(config.udp.services).length === 0) delete (config.udp as any).services;
  }
  if (config.tls.certificates.length === 0) {
    delete (config as any).tls;
  }
}
