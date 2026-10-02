// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Static Config Generator
 * Generates the Traefik static configuration (traefik.yml)
 * from an instance and global settings.
 */
import { isAcmeEmitter } from './acmeEmitter.js';
import { DNS_RESOLVER, HTTP_RESOLVER, DEFAULT_ACME_STORAGE, HTTP_ACME_STORAGE, needsDnsResolver, needsHttpResolver, dnsProvidersInScope, dnsResolverName, dnsAcmeStorage, type InstanceCertScope } from './acmeModes.js';

/** Instance with entryPoints, config, and hierarchy info from Prisma (+ domains' certMode, A2) */
interface InstanceForStaticConfig extends InstanceCertScope {
  name: string;
  role: string;
  parentId: string | null;
  dashboardPort: number | null;
  metricsPort: number | null;
  httpPort: number;
  httpsPort: number;
  dockerEnabled: boolean;
  dockerExposedByDefault: boolean;
  dockerNetwork: string | null;
  entryPoints: Array<{
    name: string;
    port: number;
    transport: string;
    routingMode: string;
    proxyProtocol: boolean;
    forwardedHeaders: boolean;
    certResolver: string | null;
    readTimeoutSec?: number;
    writeTimeoutSec?: number;
    idleTimeoutSec?: number;
  }>;
  config: {
    acmeEmail: string | null;
    acmeStorage: string | null;
  } | null;
}

/** Global app settings relevant to static config generation */
interface GlobalSettingsForStaticConfig {
  acmeEmail?: string | null;
  acmeServer?: string | null;
  acmeChallengeType?: string;
  dnsProvider?: string | null;
  dnsDelayBeforeCheck?: number;
  dnsResolvers?: string[];
}

/** Entry point config in static config */
interface StaticEntryPointConfig {
  address: string;
  proxyProtocol?: { trustedIPs: string[] };
  forwardedHeaders?: { trustedIPs: string[] };
  transport?: { respondingTimeouts: Record<string, string> };
}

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
const DEFAULT_TIMEOUTS = { readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180 };

function respondingTimeouts(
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

/** Docker provider config */
interface DockerProviderConfig {
  exposedByDefault: boolean;
  watch: boolean;
  network?: string;
}

/** Traefik static config structure */
interface TraefikStaticConfig {
  api: { dashboard: boolean; insecure: boolean };
  ping?: Record<string, never>;
  entryPoints: Record<string, StaticEntryPointConfig>;
  providers: {
    file: { filename?: string; directory?: string; watch: boolean };
    docker?: DockerProviderConfig;
  };
  log: { level: string };
  certificatesResolvers?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Certificate resolvers of an emitting instance (A2):
 *  - `letsencrypt` (unchanged: challenge from the global settings, acme.json) when any
 *    domain in scope is DNS_WILDCARD, or when the instance has no domain yet;
 *  - `letsencrypt-http` (HTTP-01 on the HTTP entry point, acme-http.json) when any
 *    domain in scope is HTTP_PER_HOST. Both coexist on a mixed instance.
 * Returns null (with a warning) when no ACME email is configured.
 */
function buildCertResolvers(instance: InstanceForStaticConfig, globalSettings: GlobalSettingsForStaticConfig | null): Record<string, unknown> | null {
  // Find HTTP entry point for ACME challenge
  const httpEntryPoint: string = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP')?.name || 'web';

  // Priority: Instance email > Global settings email > null (will cause validation error)
  const acmeEmail: string | null = instance.config?.acmeEmail || globalSettings?.acmeEmail || null;
  const acmeServer: string = globalSettings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory';

  // Only add certificate resolvers if email is configured
  if (!acmeEmail) {
    // Log warning but don't add invalid config
    console.warn(`[TraefikService] No ACME email configured for instance ${instance.name}. Let's Encrypt will not work.`);
    return null;
  }

  const resolvers: Record<string, unknown> = {};

  if (needsDnsResolver(instance)) {
    // Choose between HTTP and DNS challenge based on settings
    const challengeType: string = globalSettings?.acmeChallengeType || 'HTTP';

    if (challengeType === 'DNS' && globalSettings?.dnsProvider) {
      // DNS-01: one resolver per provider in use (L2). OVH keeps `letsencrypt` + acme.json —
      // an all-OVH setup produces exactly the pre-L2 block.
      for (const provider of dnsProvidersInScope(instance, globalSettings.dnsProvider)) {
        const legacy = dnsResolverName(provider) === DNS_RESOLVER;
        resolvers[dnsResolverName(provider)] = { acme: {
          email: acmeEmail,
          storage: legacy ? (instance.config?.acmeStorage || DEFAULT_ACME_STORAGE) : dnsAcmeStorage(provider),
          caServer: acmeServer,
          dnsChallenge: {
            provider: provider.toLowerCase(),
            propagation: {
              delayBeforeChecks: `${globalSettings?.dnsDelayBeforeCheck || 30}s`
            },
            resolvers: globalSettings?.dnsResolvers || ['8.8.8.8:53', '1.1.1.1:53']
          },
        } };
      }
    } else {
      // HTTP-01 Challenge (default)
      resolvers[DNS_RESOLVER] = { acme: {
        email: acmeEmail,
        storage: instance.config?.acmeStorage || DEFAULT_ACME_STORAGE,
        caServer: acmeServer,
        httpChallenge: {
          entryPoint: httpEntryPoint
        },
      } };
    }
  }

  if (needsHttpResolver(instance)) {
    // Per-host certificates via HTTP-01: no DNS credential, no wildcard, own storage
    // file (Traefik wants one storage per resolver). Routers bind to it in Lot A3.
    resolvers[HTTP_RESOLVER] = {
      acme: {
        email: acmeEmail,
        storage: HTTP_ACME_STORAGE,
        caServer: acmeServer,
        httpChallenge: { entryPoint: httpEntryPoint },
      },
    };
  }

  return resolvers;
}

/**
 * Generate the static Traefik configuration
 * @param instance - The Traefik instance with entryPoints, config, etc.
 * @param globalSettings - Global app settings (ACME email, challenge type, etc.)
 * @returns The static config object
 */
export function generateStaticConfig(instance: InstanceForStaticConfig, globalSettings: GlobalSettingsForStaticConfig | null): Record<string, unknown> {
  const isInternalDispatcher: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;

  const config: TraefikStaticConfig = {
    api: {
      dashboard: true,
      // insecure serves the API/dashboard on :8080 with NO auth. Only when a
      // dashboardPort is requested, and that port is published on 127.0.0.1
      // only (composeGenerator) — without insecure nothing listens on 8080.
      insecure: instance.dashboardPort ? true : false
    },
    // Enable ping endpoint for health checks (especially for internal dispatchers)
    ping: isInternalDispatcher ? {} : undefined,
    entryPoints: {},
    providers: {
      // FEAT-CUSTOMCFG: the Master reads a DIRECTORY (generated.yml + optional
      // custom.yml merged by Traefik); dispatchers keep the single-file mode.
      file: instance.role === 'MASTER'
        ? { directory: '/etc/traefik/dynamic', watch: true }
        : { filename: '/etc/traefik/dynamic.yml', watch: true }
    },
    log: {
      level: 'INFO'
    }
  };

  // A1/EXP-01: the Docker provider is deliberately DISABLED in generated
  // instances. The socket is no longer mounted (A1), so emitting providers.docker
  // would point Traefik at a non-existent endpoint and break startup. Instances
  // route to external backends via providers.file; Docker discovery is the api's
  // job (via dockerproxy). The dockerEnabled toggle may persist in DB/UI but is
  // INERT here — a future toggle can never reopen EXP-01.
  if (instance.dockerEnabled) {
    console.warn(`[StaticConfig] providers.docker disabled for ${instance.name} — dockerEnabled ignored (A1/EXP-01: socket removed; discovery is API-only via dockerproxy)`);
  }

  // Remove undefined keys
  if (!config.ping) delete config.ping;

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
          trustedIPs: ['127.0.0.1/32', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']
        };
      }

      // Add forwarded headers for HTTP/HTTPS
      if (ep.forwardedHeaders && (ep.routingMode === 'HTTP' || ep.routingMode === 'HTTPS')) {
        config.entryPoints[ep.name].forwardedHeaders = {
          trustedIPs: ['127.0.0.1/32', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']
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
          trustedIPs: ['127.0.0.1/32', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']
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

  // Add Let's Encrypt certificate resolver only for instances that handle TLS:
  // - MASTER: always handles TLS from public
  // - DISPATCHER without parent: standalone dispatcher, handles its own TLS
  // - DISPATCHER with parent: receives HTTP from Master, NO certificate resolver needed
  // EXP02-ACME: the SAME predicate now gates OVH_* env injection (composeGenerator)
  // so emission and injection can never diverge again. Behaviour unchanged here.
  if (isAcmeEmitter(instance)) {
    const resolvers = buildCertResolvers(instance, globalSettings);
    if (resolvers) config.certificatesResolvers = resolvers;
  }

  // Prometheus metrics — expose Traefik's own data-plane metrics on a
  // dedicated internal entry point (:8082), published on the host via
  // metricsPort. Per-entrypoint/router/service labels enable per-domain RPS,
  // open connections and latency.
  if (instance.metricsPort) {
    config.entryPoints.metrics = { address: ':8082' };
    config.metrics = {
      prometheus: {
        entryPoint: 'metrics',
        addEntryPointsLabels: true,
        addRoutersLabels: true,
        addServicesLabels: true,
      },
    };
  }

  return config;
}
