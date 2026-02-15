/**
 * TCP/UDP Route Generator
 * Generates TCP passthrough and UDP route configurations.
 */

/** Parsed service address (host:port) */
export interface ParsedServiceAddress {
  host: string;
  port: number;
  address: string;
}

/** Mutable dynamic config structure (TCP/UDP sections) */
interface DynamicConfigForTcpUdp {
  tcp: {
    routers: Record<string, any>;
    services: Record<string, any>;
  };
  udp: {
    routers: Record<string, any>;
    services: Record<string, any>;
  };
  [key: string]: any;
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

  config.tcp.routers[routerName] = {
    rule: subdomain === '@'
      ? `HostSNI(\`${domainName}\`)`
      : `HostSNI(\`${subdomain}.${domainName}\`)`,
    service: serviceName,
    entryPoints: tcpEntryPoints.length > 0 ? tcpEntryPoints : ['websecure']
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
  udpEntryPoints: string[]
): boolean {
  const udpAddress = parseServiceAddress(serviceUrl, 'udp');
  if (!udpAddress) {
    console.error(`[TraefikService] Skipping UDP route ${routerName}: invalid serviceUrl "${serviceUrl}"`);
    return false;
  }

  config.udp.routers[routerName] = {
    service: serviceName,
    entryPoints: udpEntryPoints
  };

  config.udp.services[serviceName] = {
    loadBalancer: {
      servers: [{ address: udpAddress.address }]
    }
  };

  return true;
}
