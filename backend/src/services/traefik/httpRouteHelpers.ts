// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * HTTP Route Helpers
 * Builds middlewares and service configs for HTTP/HTTPS routes.
 */

import type { TraefikRouterConfig, TraefikServiceConfig, TraefikMiddlewareConfig } from './dynamicConfigGenerator.js';
import { verifyTransport, type VerifyService } from './backendVerify.js';

/** Route with full relations from Prisma (including optional linked service) */
interface RouteWithService {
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

/** HTTP section of the dynamic config */
interface HttpConfig {
  routers: Record<string, TraefikRouterConfig>;
  services: Record<string, TraefikServiceConfig>;
  middlewares: Record<string, TraefikMiddlewareConfig>;
}

/**
 * Build the middlewares list for a route and register them in config.
 * Returns the array of middleware names to attach to the router.
 */
export function buildRouteMiddlewares(
  httpConfig: HttpConfig,
  route: RouteWithService,
  routerName: string,
  middlewarePresets: Record<string, Record<string, unknown>> = {}
): string[] {
  // route.middlewares holds preset NAMES. A referenced preset is emitted once in
  // http.middlewares (it was never emitted before → "middleware does not exist",
  // dead router); an unknown name is dropped with a warning instead of breaking
  // the whole router.
  const routeMiddlewares: string[] = [];
  for (const name of Array.isArray(route.middlewares) ? route.middlewares : []) {
    const preset = middlewarePresets[name];
    if (!preset) {
      console.warn(`[Config] Route "${route.name}": unknown middleware preset "${name}" ignored`);
      continue;
    }
    httpConfig.middlewares[name] = preset as TraefikMiddlewareConfig;
    routeMiddlewares.push(name);
  }

  // Strip prefix middleware
  if (route.stripPrefix && route.pathPrefix) {
    const stripMwName: string = `strip-${routerName}`;
    httpConfig.middlewares[stripMwName] = {
      stripPrefix: {
        prefixes: [route.pathPrefix]
      }
    };
    routeMiddlewares.push(stripMwName);
  }

  // Custom headers middleware
  if (route.customHeaders && Object.keys(route.customHeaders).length > 0) {
    const headersMwName: string = `headers-${routerName}`;
    httpConfig.middlewares[headersMwName] = {
      headers: {
        customRequestHeaders: route.customHeaders
      }
    };
    routeMiddlewares.push(headersMwName);
  }

  // IP whitelist middleware
  if (route.ipWhitelist && route.ipWhitelist.length > 0) {
    const ipMwName: string = `ipwhitelist-${routerName}`;
    httpConfig.middlewares[ipMwName] = {
      ipAllowList: {
        sourceRange: route.ipWhitelist
      }
    };
    routeMiddlewares.push(ipMwName);
  }

  // Basic auth middleware
  if (route.basicAuth) {
    const authMwName: string = `basicauth-${routerName}`;
    httpConfig.middlewares[authMwName] = {
      basicAuth: {
        users: [route.basicAuth]
      }
    };
    routeMiddlewares.push(authMwName);
  }

  return routeMiddlewares;
}

/**
 * Build the Traefik load balancer service config for a route.
 * Service is the single source of truth for backend URLs.
 * Routes without a linked service are skipped with a warning.
 */
export function buildServiceConfig(route: RouteWithService): TraefikServiceConfig {
  const serviceConfig: TraefikServiceConfig = {
    loadBalancer: { servers: [] }
  };

  const linkedService = route.service;
  if (!linkedService || !linkedService.backends || linkedService.backends.length === 0) {
    // No service linked — use serviceUrl as last resort
    if (!route.serviceUrl || route.serviceUrl.trim() === '') {
      console.error(`[Config] Route "${route.name}" has no backends AND no serviceUrl — skipping`);
      serviceConfig.loadBalancer.servers = [{ url: 'http://127.0.0.1' }]; // noop to prevent Traefik crash
    } else {
      // Ensure URL has protocol prefix
      const url = route.serviceUrl.includes('://') ? route.serviceUrl : `http://${route.serviceUrl}`;
      console.warn(`[Config] Route "${route.name}" has no linked service, using serviceUrl fallback: ${url}`);
      serviceConfig.loadBalancer.servers = [{ url }];
    }
    serviceConfig.loadBalancer.passHostHeader = route.passHostHeader !== false;
  } else {
    // Service backends are the source of truth — junction carries port/protocol, backend carries host
    serviceConfig.loadBalancer.servers = linkedService.backends.map((junction: {
      port: number; protocol: string; weight: number | null;
      backend: { host: string };
    }) => {
      const server: { url: string; weight?: number } = {
        url: `${junction.protocol}://${junction.backend.host}:${junction.port}`
      };
      if (linkedService.lbStrategy === 'WEIGHTED' && junction.weight) {
        server.weight = junction.weight;
      }
      return server;
    });

    serviceConfig.loadBalancer.passHostHeader = linkedService.lbPassHostHeader !== false;

    // Backend uses a self-signed / mismatched cert (Proxmox, iDRAC, IPMI, …).
    // Reference the shared transport defined at the dynamic config root.
    if ((linkedService as { insecureSkipVerify?: boolean }).insecureSkipVerify) {
      serviceConfig.loadBalancer.serversTransport = 'insecure-skip-verify';
    }
    // Track 2 brique 3: real strict bridging — its own transport (serverName + trust anchor), registered by the caller
    const strict = verifyTransport(linkedService as unknown as VerifyService);
    if (strict) serviceConfig.loadBalancer.serversTransport = strict.name;

    // Sticky sessions configuration
    if (linkedService.lbStickySessions) {
      serviceConfig.loadBalancer.sticky = {
        cookie: {
          name: linkedService.lbCookieName || 'traefik_sticky',
          secure: true,
          httpOnly: true
        }
      };
    }

    // Traefik health check: ONLY when user explicitly configured a health path
    // AND method is HTTP-based. Without a real health endpoint, Traefik will
    // mark ALL backends as unhealthy (even with 24 backends) → 503.
    // Our scheduler handles monitoring + alerts for all services without affecting traffic.
    const hasExplicitHealthPath = linkedService.lbHealthPath && linkedService.lbHealthPath.trim() !== '';
    if (linkedService.lbHealthCheck && hasExplicitHealthPath
        && linkedService.healthCheckMethod !== 'TCP'
        && linkedService.healthCheckMethod !== 'NONE'
        && linkedService.healthCheckMethod !== 'ICMP') {
      const interval = linkedService.lbHealthInterval || '10s';
      const timeout = linkedService.lbHealthTimeout || '3s';
      // Validate timeout < interval (parse seconds)
      const intervalSec = parseInt(interval) || 10;
      const timeoutSec = parseInt(timeout) || 3;
      if (timeoutSec < intervalSec) {
        serviceConfig.loadBalancer.healthCheck = {
          path: linkedService.lbHealthPath || '/',
          interval,
          timeout
        };
      } else {
        console.warn(`[Config] Route "${route.name}": health check timeout (${timeout}) >= interval (${interval}), skipping health check`);
      }
    }
  }

  // Response timeout for long connections / WebSocket
  if (route.websocket || route.responseTimeout > 0) {
    serviceConfig.loadBalancer.responseForwarding = {
      flushInterval: '100ms'
    };
  }

  return serviceConfig;
}
