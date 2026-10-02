// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * TCP/UDP Route Generator
 * Generates TCP passthrough and UDP route configurations.
 */

import type {
  DynamicConfigMutable,
} from './dynamicConfigGenerator.js';

/** Parsed service address (host:port) */
export interface ParsedServiceAddress {
  host: string;
  port: number;
  address: string;
}

/** Mutable dynamic config structure (TCP/UDP sections) */
type DynamicConfigForTcpUdp = Pick<DynamicConfigMutable, 'tcp' | 'udp'>;

/**
 * Parse TCP/UDP service URL and extract host:port
 * Returns { host, port, address } or null if invalid
 */
export function parseServiceAddress(serviceUrl: string | null | undefined, _protocol: string = 'tcp'): ParsedServiceAddress | null {
  if (!serviceUrl) return null;

  // Try to match protocol://host:port or just host:port
  const urlMatch = serviceUrl.match(/(?:(?:tcp|udp|http|https):\/\/)?([^:/\s]+):(\d+)/);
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
 * Generate a TCP route (SNI-based passthrough routing)
 */
export function generateTcpRoute(
  config: DynamicConfigForTcpUdp,
  routerName: string,
  serviceName: string,
  domainName: string,
  subdomain: string,
  serviceUrl: string,
  tlsEnabled: boolean,
  tcpEntryPoints: string[]
): boolean {
  const tcpAddress = parseServiceAddress(serviceUrl, 'tcp');
  if (!tcpAddress) {
    console.error(`[TraefikService] Skipping TCP route ${routerName}: invalid serviceUrl "${serviceUrl}"`);
    return false;
  }

  // A TCP router needs a TCP_PASSTHROUGH entrypoint: falling back to the HTTP
  // `websecure` entrypoint produced a router Traefik could never serve.
  if (tcpEntryPoints.length === 0) {
    console.warn(`[TraefikService] Skipping TCP route ${routerName}: the instance has no TCP_PASSTHROUGH entrypoint`);
    return false;
  }
  const host: string = subdomain === '@' ? domainName : `${subdomain}.${domainName}`;
  // Without TLS there is no SNI to match on: Traefik refuses a non-catchall
  // HostSNI on a plain TCP router, so use the catch-all.
  if (!tlsEnabled) {
    console.warn(`[TraefikService] TCP route ${routerName}: no TLS, HostSNI(\`${host}\`) cannot match — using HostSNI(\`*\`)`);
  }
  config.tcp.routers[routerName] = {
    rule: tlsEnabled ? `HostSNI(\`${host}\`)` : 'HostSNI(`*`)',
    service: serviceName,
    entryPoints: tcpEntryPoints
  };

  if (tlsEnabled) {
    config.tcp.routers[routerName].tls = {
      passthrough: true
    };
  }

  config.tcp.services[serviceName] = {
    loadBalancer: {
      servers: [{ address: tcpAddress.address }]
    }
  };

  return true;
}

/**
 * Generate a UDP route (no routing rules, entry-point based)
 */
export function generateUdpRoute(
  config: DynamicConfigForTcpUdp,
  routerName: string,
  serviceName: string,
  serviceUrl: string,
  entryPoint: string | null
): boolean {
  const udpAddress = parseServiceAddress(serviceUrl, 'udp');
  if (!udpAddress) {
    console.error(`[TraefikService] Skipping UDP route ${routerName}: invalid serviceUrl "${serviceUrl}"`);
    return false;
  }
  // UDP routers have no rule: binding every route to every UDP entrypoint made
  // them fight for the same ports. The caller assigns one entrypoint per route.
  if (!entryPoint) {
    console.warn(`[TraefikService] Skipping UDP route ${routerName}: no free UDP entrypoint left on this instance`);
    return false;
  }

  config.udp.routers[routerName] = {
    service: serviceName,
    entryPoints: [entryPoint]
  };

  config.udp.services[serviceName] = {
    loadBalancer: {
      servers: [{ address: udpAddress.address }]
    }
  };

  return true;
}
