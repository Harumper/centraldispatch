/**
 * Static Config Generator
 * Generates the Traefik static configuration (traefik.yml)
 * from an instance and global settings.
 */

/** Instance with entryPoints, config, and hierarchy info from Prisma */
interface InstanceForStaticConfig {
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
        }
      };
      // NO websecure entry point - Master terminates TLS
    } else {
      // Master or standalone dispatcher needs both HTTP and HTTPS
      config.entryPoints.web = { address: `:${instance.httpPort}` };
      config.entryPoints.websecure = { address: `:${instance.httpsPort}` };
    }
  }

  // Add Let's Encrypt certificate resolver only for instances that handle TLS:
  // - MASTER: always handles TLS from public
  // - DISPATCHER without parent: standalone dispatcher, handles its own TLS
  // - DISPATCHER with parent: receives HTTP from Master, NO certificate resolver needed
  // Note: isInternalDispatcher already defined above in fallback logic
  const isInternalDispatcherForAcme: boolean = instance.role === 'DISPATCHER' && !!instance.parentId;
  const hasHttpsEntryPoint: boolean = instance.entryPoints?.some(ep => ep.routingMode === 'HTTPS' && ep.certResolver) ?? false;

  if (!isInternalDispatcherForAcme && (instance.role === 'MASTER' || hasHttpsEntryPoint)) {
    // Find HTTP entry point for ACME challenge
    const httpEntryPoint: string = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP')?.name || 'web';

    // Priority: Instance email > Global settings email > null (will cause validation error)
    const acmeEmail: string | null = instance.config?.acmeEmail || globalSettings?.acmeEmail || null;
    const acmeServer: string = globalSettings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory';

    // Only add certificate resolver if email is configured
    if (acmeEmail) {
      const acmeConfig: Record<string, unknown> = {
        email: acmeEmail,
        storage: instance.config?.acmeStorage || '/letsencrypt/acme.json',
        caServer: acmeServer,
      };

      // Choose between HTTP and DNS challenge based on settings
      const challengeType: string = globalSettings?.acmeChallengeType || 'HTTP';

      if (challengeType === 'DNS' && globalSettings?.dnsProvider) {
        // DNS-01 Challenge
        const dnsProvider: string = globalSettings.dnsProvider.toLowerCase();
        acmeConfig.dnsChallenge = {
          provider: dnsProvider,
          propagation: {
            delayBeforeChecks: `${globalSettings?.dnsDelayBeforeCheck || 30}s`
          },
          resolvers: globalSettings?.dnsResolvers || ['8.8.8.8:53', '1.1.1.1:53']
        };
      } else {
        // HTTP-01 Challenge (default)
        acmeConfig.httpChallenge = {
          entryPoint: httpEntryPoint
        };
      }

      config.certificatesResolvers = {
        letsencrypt: {
          acme: acmeConfig
        }
      };
    } else {
      // Log warning but don't add invalid config
      console.warn(`[TraefikService] No ACME email configured for instance ${instance.name}. Let's Encrypt will not work.`);
    }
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
