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
import { generateTcpRoute, generateUdpRoute } from './tcpUdpRouteGenerator.js';
import { buildRouteMiddlewares, buildServiceConfig } from './httpRouteHelpers.js';

/** Route with full relations from Prisma (including optional linked service) */
interface RouteWithService {
  id: string;
  name: string;
  type: string;
  subdomain: string;
  pathPrefix: string | null;
  serviceUrl: string;
  tlsEnabled: boolean;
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
  } | null;
}

/** Domain containing routes */
interface DomainWithRoutes {
  name: string;
  certificateType: string;
  localCertificate: { certPath: string; keyPath: string } | null;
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
export function generateDomainRoutes(
  config: DynamicConfigMutable,
  instance: InstanceForRoutes,
  entryPointSets: EntryPointSets
): void {
  const { tcpEntryPoints, udpEntryPoints } = entryPointSets;

  for (const domain of instance.domains) {
    for (const route of domain.routes) {
      const slug: string = route.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const uniqueSuffix: string = route.id.slice(0, 8);
      const routerName: string = `router-${slug}-${uniqueSuffix}`;
      const serviceName: string = `service-${slug}-${uniqueSuffix}`;

      if (route.type === 'TCP') {
        generateTcpRoute(
          config, routerName, serviceName, domain.name,
          route.subdomain, route.serviceUrl, route.tlsEnabled, tcpEntryPoints
        );
      } else if (route.type === 'UDP') {
        generateUdpRoute(config, routerName, serviceName, route.serviceUrl, udpEntryPoints);
      } else {
        generateHttpRoute(config, route, domain, instance, routerName, serviceName, entryPointSets);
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
  entryPointSets: EntryPointSets
): void {
  const { httpEntryPoints, httpsEntryPoints } = entryPointSets;

  let rule: string = '';
  if (route.subdomain === '@') {
    rule = `Host(\`${domain.name}\`)`;
  } else if (route.subdomain === '*') {
    const escapedDomainName: string = domain.name.replace(/\./g, '[.]');
    rule = `HostRegexp(\`[a-z0-9.-]+[.]${escapedDomainName}\`)`;
  } else {
    rule = `Host(\`${route.subdomain}.${domain.name}\`)`;
  }

  if (route.pathPrefix) {
    rule += ` && PathPrefix(\`${route.pathPrefix}\`)`;
  }

  // Internal dispatchers receive HTTP from Master (TLS already terminated)
  const isInternalDispatcher: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;
  const useTls: boolean = route.tlsEnabled && !isInternalDispatcher;

  config.http.routers[routerName] = {
    rule,
    service: serviceName,
    entryPoints: isInternalDispatcher
      ? (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])
      : (useTls
        ? (httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'])
        : (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])),
    priority: route.priority || 0
  };

  // Add TLS config (not for internal dispatchers - Master handles TLS)
  if (useTls) {
    if (domain.certificateType === 'MKCERT') {
      if (domain.localCertificate) {
        // Use certificate from tls.certificates section
        config.http.routers[routerName].tls = {};
      } else {
        // MKCERT domain but no certificate generated yet — skip TLS to avoid errors
        console.warn(`[Config] Route "${route.name}": MKCERT domain "${domain.name}" has no local certificate, TLS disabled`);
      }
    } else if (domain.certificateType === 'NONE') {
      // No TLS configured — skip
      console.warn(`[Config] Route "${route.name}": domain "${domain.name}" has no certificate type, TLS disabled`);
    } else {
      // Let's Encrypt or Manual — use cert resolver
      config.http.routers[routerName].tls = {
        certResolver: route.certResolver || 'letsencrypt'
      };
    }
  }

  // Build and attach middlewares
  const routeMiddlewares = buildRouteMiddlewares(config.http, route, routerName);
  if (routeMiddlewares.length > 0) {
    config.http.routers[routerName].middlewares = routeMiddlewares;
  }

  // Build and attach service config
  config.http.services[serviceName] = buildServiceConfig(route);
}
