// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Entry points of the generated static config. Extracted from staticConfigGenerator (Q1):
 * the DB-defined entry points (with PROXY protocol, forwarded headers and per-entry-point
 * responding timeouts), and the legacy fallback for instances without any — internal
 * dispatchers listen on :80 behind their Master, everyone else on :httpPort/:httpsPort.
 * Behaviour byte-identical to the previous inline section.
 */
import type { InstanceForStaticConfig, TraefikStaticConfig } from './staticConfigGenerator.js';

/**
 * transport.respondingTimeouts for HTTP(S) entry points, in seconds (0 =
 * unlimited, Traefik semantics). Traefik v3 defaults to readTimeout=60s
 * (anti-slowloris), which kills any request whose body takes >60s to read —
 * a `docker push` of a ~300MB layer is ONE such PATCH request and can never
 * succeed (GitLab registry: "client disconnected during blob PATCH",
 * observed 2026-08-17). Our defaults raise ONLY readTimeout (600s keeps a
 * bound); writeTimeout=0 and idleTimeout=180s mirror Traefik's own defaults
 * so response streaming and keep-alive behaviour stay untouched.
 */
/** Private/loopback ranges whose forwarded headers / PROXY protocol Traefik may trust (LAN reverse-proxy). */
export const TRUSTED_PRIVATE_RANGES = ['127.0.0.1/32', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];

export const DEFAULT_TIMEOUTS = { readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180 };

export function respondingTimeouts(
  ep?: { readTimeoutSec?: number; writeTimeoutSec?: number; idleTimeoutSec?: number }
): { respondingTimeouts: Record<string, string> } {
  return {
    respondingTimeouts: {
      readTimeout: `${ep?.readTimeoutSec ?? DEFAULT_TIMEOUTS.readTimeoutSec}s`,
      writeTimeout: `${ep?.writeTimeoutSec ?? DEFAULT_TIMEOUTS.writeTimeoutSec}s`,
      idleTimeout: `${ep?.idleTimeoutSec ?? DEFAULT_TIMEOUTS.idleTimeoutSec}s`,
    },
  };
}

/** Fill `config.entryPoints` exactly as the inline section used to. */
export function applyEntryPoints(config: TraefikStaticConfig, instance: InstanceForStaticConfig): void {
  // Generate entry points from database
  if (instance.entryPoints && instance.entryPoints.length > 0) {
    for (const ep of instance.entryPoints) {
      const address: string = ep.transport === 'UDP'
        ? `:${ep.port}/udp`
        : `:${ep.port}`;

      config.entryPoints[ep.name] = { address };

      // Add proxy protocol if enabled
      if (ep.proxyProtocol) {
        config.entryPoints[ep.name].proxyProtocol = {
          trustedIPs: [...TRUSTED_PRIVATE_RANGES]
        };
      }

      // Add forwarded headers for HTTP/HTTPS
      if (ep.forwardedHeaders && (ep.routingMode === 'HTTP' || ep.routingMode === 'HTTPS')) {
        config.entryPoints[ep.name].forwardedHeaders = {
          trustedIPs: [...TRUSTED_PRIVATE_RANGES]
        };
      }

      // respondingTimeouts only make sense where Traefik parses HTTP requests
      if (ep.routingMode === 'HTTP' || ep.routingMode === 'HTTPS') {
        config.entryPoints[ep.name].transport = respondingTimeouts(ep);
      }
    }
  } else {
    // Fallback to legacy ports if no entry points defined
    const isInternalDispatcher: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;

    if (isInternalDispatcher) {
      // Internal dispatchers only need HTTP entry point (Master handles TLS)
      // Add forwardedHeaders to trust X-Forwarded-* from Master
      config.entryPoints.web = {
        address: ':80',
        forwardedHeaders: {
          trustedIPs: [...TRUSTED_PRIVATE_RANGES]
        },
        transport: respondingTimeouts()
      };
      // NO websecure entry point - Master terminates TLS
    } else {
      // Master or standalone dispatcher needs both HTTP and HTTPS
      config.entryPoints.web = { address: `:${instance.httpPort}`, transport: respondingTimeouts() };
      config.entryPoints.websecure = { address: `:${instance.httpsPort}`, transport: respondingTimeouts() };
    }
  }
}
