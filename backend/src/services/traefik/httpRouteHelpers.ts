/**
 * HTTP Route Helpers
 * Builds middlewares and service configs for HTTP/HTTPS routes.
 */

import type { TraefikRouterConfig, TraefikServiceConfig, TraefikMiddlewareConfig } from './dynamicConfigGenerator.js';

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
      url: string;
      weight: number | null;
    }>;
    lbStrategy: string;
    lbPassHostHeader: boolean;
    lbStickySessions: boolean;
    lbCookieName: string | null;
    lbHealthCheck: boolean;
    lbHealthPath: string | null;
    lbHealthInterval: string;
    lbHealthTimeout: string;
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
  routerName: string
): string[] {
  const routeMiddlewares: string[] = Array.isArray(route.middlewares) ? [...route.middlewares] : [];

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
 * Handles linked service backends, weighted LB, sticky sessions, health checks,
 * and single-backend fallback.
 */
export function buildServiceConfig(route: RouteWithService): TraefikServiceConfig {
  const serviceConfig: TraefikServiceConfig = {
    loadBalancer: { servers: [] }
  };

  const linkedService = route.service;
  if (linkedService && linkedService.backends && linkedService.backends.length > 0) {
    // Use backends from the linked service (source of truth)
    serviceConfig.loadBalancer.servers = linkedService.backends.map((backend: { url: string; weight: number | null }) => {
      const server: { url: string; weight?: number } = { url: backend.url };
      if (linkedService.lbStrategy === 'WEIGHTED' && backend.weight) {
        server.weight = backend.weight;
      }
      return server;
    });

    serviceConfig.loadBalancer.passHostHeader = linkedService.lbPassHostHeader !== false;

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

    // Health check configuration
    if (linkedService.lbHealthCheck) {
      serviceConfig.loadBalancer.healthCheck = {
        path: linkedService.lbHealthPath || '/',
        interval: linkedService.lbHealthInterval || '10s',
        timeout: linkedService.lbHealthTimeout || '3s'
      };
    }
  } else {
    // Single backend (legacy mode or no service linked)
    serviceConfig.loadBalancer.servers = [{ url: route.serviceUrl }];
    serviceConfig.loadBalancer.passHostHeader = route.passHostHeader !== false;
  }

  // Response timeout for long connections / WebSocket
  if (route.websocket || route.responseTimeout > 0) {
    serviceConfig.loadBalancer.responseForwarding = {
      flushInterval: '100ms'
    };
  }

  return serviceConfig;
}
