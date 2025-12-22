import fs from 'fs/promises';
import path from 'path';
import yaml from 'js-yaml';
import Docker from 'dockerode';
import prisma from '../config/database.js';
import { decrypt } from '../utils/encryption.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

class TraefikService {
  constructor() {
    // Path inside this container
    this.configBasePath = process.env.TRAEFIK_CONFIG_PATH || '/app/traefik-instances';
    // Actual host path for mounting in Traefik containers
    this.hostConfigPath = process.env.HOST_CONFIG_PATH || '/var/lib/docker/volumes/traefik_manager_instances/_data';
    // Certs path on host
    this.hostCertsPath = process.env.HOST_CERTS_PATH || '/docker_server/traefik_manager/certs';
  }

  async generateConfig(instanceId) {
    // Fetch instance and global settings in parallel
    const [instance, globalSettings] = await Promise.all([
      prisma.traefikInstance.findUnique({
        where: { id: instanceId },
        include: {
          domains: {
            include: {
              routes: {
                where: { enabled: true },
                include: {
                  service: {
                    include: {
                      backends: true
                    }
                  }
                }
              },
              records: { where: { traefikEnabled: true } },
              localCertificate: true
            }
          },
          children: {
            include: {
              domains: {
                include: {
                  routes: { where: { enabled: true } }  // Include routes to check if domain has active routes
                }
              },
              entryPoints: true  // Include entry points to determine child's internal port
            }
          },
          config: true,
          entryPoints: true
        }
      }),
      prisma.appSettings.findUnique({ where: { id: 'default' } })
    ]);

    // Store global settings for use in generateStaticConfig
    this._globalSettings = globalSettings;

    // Load OVH credentials if DNS challenge with OVH is configured
    if (globalSettings?.acmeChallengeType === 'DNS' &&
        globalSettings?.dnsProvider === 'OVH' &&
        globalSettings?.ovhCredentialId) {
      this._ovhCredential = await prisma.ovhCredential.findUnique({
        where: { id: globalSettings.ovhCredentialId }
      });
    } else {
      this._ovhCredential = null;
    }

    if (!instance) {
      throw new Error('Instance not found');
    }

    // Generate static config
    const staticConfig = this.generateStaticConfig(instance);

    // Generate dynamic config
    const dynamicConfig = this.generateDynamicConfig(instance);

    // Save configs
    const configPath = path.join(this.configBasePath, instance.containerName);
    await fs.mkdir(configPath, { recursive: true });

    await fs.writeFile(
      path.join(configPath, 'traefik.yml'),
      yaml.dump(staticConfig)
    );

    await fs.writeFile(
      path.join(configPath, 'dynamic.yml'),
      yaml.dump(dynamicConfig)
    );

    // Update config in database
    await prisma.traefikConfig.update({
      where: { instanceId },
      data: {
        staticConfig,
        dynamicConfig,
        version: { increment: 1 }
      }
    });

    return { staticConfig, dynamicConfig };
  }

  generateStaticConfig(instance) {
    const isInternalDispatcher = instance.role === 'DISPATCHER' && instance.parentId;

    const config = {
      api: {
        dashboard: true,
        insecure: instance.dashboardPort ? true : false
      },
      // Enable ping endpoint for health checks (especially for internal dispatchers)
      ping: isInternalDispatcher ? {} : undefined,
      entryPoints: {},
      providers: {
        file: {
          filename: '/etc/traefik/dynamic.yml',
          watch: true
        }
      },
      log: {
        level: 'INFO'
      }
    };

    // Add Docker provider if enabled (for auto-discovery of containers)
    if (instance.dockerEnabled) {
      config.providers.docker = {
        exposedByDefault: instance.dockerExposedByDefault || false,
        watch: true
      };
      // Add specific network if configured
      if (instance.dockerNetwork) {
        config.providers.docker.network = instance.dockerNetwork;
      }
    }

    // Remove undefined keys
    if (!config.ping) delete config.ping;

    // Generate entry points from database
    if (instance.entryPoints && instance.entryPoints.length > 0) {
      for (const ep of instance.entryPoints) {
        const address = ep.transport === 'UDP'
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
      const isInternalDispatcher = instance.role === 'DISPATCHER' && instance.parentId;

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
    const isInternalDispatcherForAcme = instance.role === 'DISPATCHER' && instance.parentId;
    const hasHttpsEntryPoint = instance.entryPoints?.some(ep => ep.routingMode === 'HTTPS' && ep.certResolver);

    if (!isInternalDispatcherForAcme && (instance.role === 'MASTER' || hasHttpsEntryPoint)) {
      // Find HTTP entry point for ACME challenge
      const httpEntryPoint = instance.entryPoints?.find(ep => ep.routingMode === 'HTTP')?.name || 'web';

      // Priority: Instance email > Global settings email > null (will cause validation error)
      const acmeEmail = instance.config?.acmeEmail || this._globalSettings?.acmeEmail || null;
      const acmeServer = this._globalSettings?.acmeServer || 'https://acme-v02.api.letsencrypt.org/directory';

      // Only add certificate resolver if email is configured
      if (acmeEmail) {
        const acmeConfig = {
          email: acmeEmail,
          storage: instance.config?.acmeStorage || '/letsencrypt/acme.json',
          caServer: acmeServer,
        };

        // Choose between HTTP and DNS challenge based on settings
        const challengeType = this._globalSettings?.acmeChallengeType || 'HTTP';

        if (challengeType === 'DNS' && this._globalSettings?.dnsProvider) {
          // DNS-01 Challenge
          const dnsProvider = this._globalSettings.dnsProvider.toLowerCase();
          acmeConfig.dnsChallenge = {
            provider: dnsProvider,
            propagation: {
              delayBeforeChecks: `${this._globalSettings?.dnsDelayBeforeCheck || 30}s`
            },
            resolvers: this._globalSettings?.dnsResolvers || ['8.8.8.8:53', '1.1.1.1:53']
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

    // Add Coraza WAF plugin if enabled
    if (instance.wafPluginEnabled) {
      config.experimental = {
        plugins: {
          coraza: {
            moduleName: 'github.com/jcchavezs/coraza-http-wasm-traefik',
            version: 'v0.3.0'
          }
        }
      };
      console.log(`[TraefikService] WAF plugin (Coraza) enabled for instance ${instance.name}`);
    }

    return config;
  }

  /**
   * Normalize certificate path from storage path to Traefik container path
   * Storage uses /app/certs/... but Traefik container mounts to /certs/...
   */
  normalizeCertPath(certPath) {
    if (!certPath) return certPath;
    // Replace /app/certs/ with /certs/ (container mount point)
    return certPath.replace(/^\/app\/certs\//, '/certs/');
  }

  /**
   * Parse TCP/UDP service URL and extract host:port
   * Returns { host, port } or null if invalid
   */
  parseServiceAddress(serviceUrl, protocol = 'tcp') {
    if (!serviceUrl) return null;

    // Try to match protocol://host:port or just host:port
    const urlMatch = serviceUrl.match(/(?:(?:tcp|udp|http|https):\/\/)?([^:\/\s]+):(\d+)/);
    if (!urlMatch) {
      console.warn(`[TraefikService] Invalid service URL format: ${serviceUrl}`);
      return null;
    }

    const host = urlMatch[1];
    const port = parseInt(urlMatch[2], 10);

    if (isNaN(port) || port < 1 || port > 65535) {
      console.warn(`[TraefikService] Invalid port in URL: ${serviceUrl}`);
      return null;
    }

    return { host, port, address: `${host}:${port}` };
  }

  generateDynamicConfig(instance) {
    const config = {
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
      d => d.certificateType === 'MKCERT' && d.localCertificate
    );

    for (const domain of mkcertDomains) {
      const certFile = this.normalizeCertPath(domain.localCertificate.certPath);
      const keyFile = this.normalizeCertPath(domain.localCertificate.keyPath);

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
    let httpEntryPoints = instance.entryPoints
      ?.filter(ep => ep.routingMode === 'HTTP')
      .map(ep => ep.name) || [];
    if (httpEntryPoints.length === 0) httpEntryPoints = ['web'];

    let httpsEntryPoints = instance.entryPoints
      ?.filter(ep => ep.routingMode === 'HTTPS')
      .map(ep => ep.name) || [];
    if (httpsEntryPoints.length === 0) httpsEntryPoints = ['websecure'];
    const tcpEntryPoints = instance.entryPoints
      ?.filter(ep => ep.routingMode === 'TCP_PASSTHROUGH')
      .map(ep => ep.name) || [];
    const udpEntryPoints = instance.entryPoints
      ?.filter(ep => ep.routingMode === 'UDP_PASSTHROUGH')
      .map(ep => ep.name) || [];

    // If this is a master, route to children based on their domains
    if (instance.role === 'MASTER' && instance.children.length > 0) {
      for (const child of instance.children) {
        // Get domains assigned to this child
        const childDomains = child.domains || [];

        // Skip children with no domains assigned
        if (childDomains.length === 0) {
          console.warn(`[TraefikService] Child ${child.name} has no domains assigned, skipping`);
          continue;
        }

        // Determine child's internal HTTP port (from entry points or fallback to 80)
        const childHttpEntryPoint = child.entryPoints?.find(ep => ep.routingMode === 'HTTP');
        const childInternalPort = childHttpEntryPoint?.port || 80;

        // Create a service for this child dispatcher
        // If WAF is enabled, route through Coraza container instead of directly to dispatcher
        const childServiceName = `service-dispatcher-${child.containerName}`;
        let targetUrl;
        if (child.wafEnabled && child.wafContainerName) {
          // Route through Coraza WAF container (which proxies to dispatcher)
          const wafPort = child.wafPort || 8080;
          targetUrl = `http://${child.wafContainerName}:${wafPort}`;
          console.log(`[TraefikService] WAF enabled for ${child.name}, routing through ${child.wafContainerName}`);
        } else {
          // Route directly to dispatcher
          targetUrl = `http://${child.containerName}:${childInternalPort}`;
        }
        config.http.services[childServiceName] = {
          loadBalancer: {
            servers: [
              { url: targetUrl }
            ],
            passHostHeader: true  // IMPORTANT: Forward Host header to dispatcher
            // Note: No healthCheck - dispatcher's /ping endpoint is on API port, not web port
          }
        };

        // Create routes for each domain assigned to this child
        for (const domain of childDomains) {
          // Skip domains without any enabled routes - no point routing to empty dispatcher
          const hasRoutes = domain.routes && domain.routes.length > 0;
          if (!hasRoutes) {
            console.warn(`[TraefikService] Domain ${domain.name} has no enabled routes, skipping Master route`);
            continue;
          }

          const domainSlug = domain.name.replace(/\./g, '-');

          // Determine TLS configuration based on domain's certificate type
          const isMkcert = domain.certificateType === 'MKCERT';
          const tlsConfig = isMkcert
            ? {}  // Empty = use certificate from tls.certificates section
            : {
                certResolver: 'letsencrypt',
                // Request wildcard certificate covering root + all subdomains
                // Include additional wildcardSans for multi-level subdomains (e.g., *.api.example.com)
                domains: [{
                  main: domain.name,
                  sans: [
                    `*.${domain.name}`,
                    ...(domain.wildcardSans || [])
                  ]
                }]
              };

          // Route for root domain
          const rootRouterName = `router-${domainSlug}-root`;
          config.http.routers[rootRouterName] = {
            rule: `Host(\`${domain.name}\`)`,
            service: childServiceName,
            entryPoints: httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'],
            priority: 1
          };
          // Add TLS for HTTPS
          if (httpsEntryPoints.length > 0) {
            config.http.routers[rootRouterName].tls = tlsConfig;
          }

          // Route for all subdomains (Traefik v3 regex syntax)
          // Priority -10 so Docker provider routes (auto-discovered) take precedence
          const subRouterName = `router-${domainSlug}-wildcard`;
          const escapedDomain = domain.name.replace(/\./g, '[.]');
          config.http.routers[subRouterName] = {
            rule: `HostRegexp(\`[a-z0-9.-]+[.]${escapedDomain}\`)`,
            service: childServiceName,
            entryPoints: httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'],
            priority: -10
          };
          if (httpsEntryPoints.length > 0) {
            config.http.routers[subRouterName].tls = tlsConfig;
          }

          // HTTP to HTTPS redirect routers (on web/HTTP entrypoint) - only if forceHttps is enabled
          // IMPORTANT: Exclude ACME challenge path to allow Let's Encrypt HTTP-01 validation
          // Note: ACME challenge exclusion not needed for MKCERT domains
          if (httpEntryPoints.length > 0 && domain.forceHttps !== false) {
            const acmeExclusion = isMkcert ? '' : ' && !PathPrefix(`/.well-known/acme-challenge/`)';

            // Redirect root domain
            config.http.routers[`redirect-${domainSlug}-root`] = {
              rule: `Host(\`${domain.name}\`)${acmeExclusion}`,
              entryPoints: httpEntryPoints,
              middlewares: ['redirect-to-https'],
              service: childServiceName,
              priority: 1
            };
            // Redirect subdomains (Traefik v3 regex syntax)
            // Priority -10 so Docker provider routes (auto-discovered) take precedence
            config.http.routers[`redirect-${domainSlug}-wildcard`] = {
              rule: `HostRegexp(\`[a-z0-9.-]+[.]${escapedDomain}\`)${acmeExclusion}`,
              entryPoints: httpEntryPoints,
              middlewares: ['redirect-to-https'],
              service: childServiceName,
              priority: -10
            };
          }
        }
      }
    }

    // Generate routes for domains
    for (const domain of instance.domains) {
      for (const route of domain.routes) {
        const routerName = `router-${route.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
        const serviceName = `service-${route.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

        // Handle different route types
        if (route.type === 'TCP') {
          // Parse and validate service URL
          const tcpAddress = this.parseServiceAddress(route.serviceUrl, 'tcp');
          if (!tcpAddress) {
            console.error(`[TraefikService] Skipping TCP route ${route.name}: invalid serviceUrl "${route.serviceUrl}"`);
            continue;
          }

          // TCP passthrough routing (uses SNI for TLS)
          config.tcp.routers[routerName] = {
            rule: route.subdomain === '@'
              ? `HostSNI(\`${domain.name}\`)`
              : `HostSNI(\`${route.subdomain}.${domain.name}\`)`,
            service: serviceName,
            entryPoints: tcpEntryPoints.length > 0 ? tcpEntryPoints : ['websecure']
          };

          if (route.tlsEnabled) {
            config.tcp.routers[routerName].tls = {
              passthrough: true  // Don't terminate TLS, pass to backend
            };
          }

          config.tcp.services[serviceName] = {
            loadBalancer: {
              servers: [{ address: tcpAddress.address }]
            }
          };

        } else if (route.type === 'UDP') {
          // Parse and validate service URL
          const udpAddress = this.parseServiceAddress(route.serviceUrl, 'udp');
          if (!udpAddress) {
            console.error(`[TraefikService] Skipping UDP route ${route.name}: invalid serviceUrl "${route.serviceUrl}"`);
            continue;
          }

          // UDP routing (no routing rules, just entry points)
          config.udp.routers[routerName] = {
            service: serviceName,
            entryPoints: udpEntryPoints
          };

          config.udp.services[serviceName] = {
            loadBalancer: {
              servers: [{ address: udpAddress.address }]
            }
          };

        } else {
          // HTTP/HTTPS routing (default)
          let rule = '';
          if (route.subdomain === '@') {
            rule = `Host(\`${domain.name}\`)`;
          } else if (route.subdomain === '*') {
            // Traefik v3 regex syntax - use [.] instead of \\.
            const escapedDomainName = domain.name.replace(/\./g, '[.]');
            rule = `HostRegexp(\`[a-z0-9.-]+[.]${escapedDomainName}\`)`;
          } else {
            rule = `Host(\`${route.subdomain}.${domain.name}\`)`;
          }

          if (route.pathPrefix) {
            rule += ` && PathPrefix(\`${route.pathPrefix}\`)`;
          }

          // Internal dispatchers (with parent) receive HTTP from Master (TLS already terminated)
          const isInternalDispatcher = instance.role === 'DISPATCHER' && instance.parentId;
          const useTls = route.tlsEnabled && !isInternalDispatcher;

          // Router config
          config.http.routers[routerName] = {
            rule,
            service: serviceName,
            // Internal dispatchers always use HTTP (port 80), others depend on tlsEnabled
            entryPoints: isInternalDispatcher
              ? (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])
              : (useTls
                ? (httpsEntryPoints.length > 0 ? httpsEntryPoints : ['websecure'])
                : (httpEntryPoints.length > 0 ? httpEntryPoints : ['web'])),
            priority: route.priority || 0
          };

          // Add TLS if enabled (but not for internal dispatchers - Master handles TLS)
          if (useTls) {
            // Check if domain uses mkcert certificate
            if (domain.certificateType === 'MKCERT' && domain.localCertificate) {
              // Use file-based certificate (no certResolver)
              config.http.routers[routerName].tls = {};
            } else {
              // Use Let's Encrypt or other resolver
              config.http.routers[routerName].tls = {
                certResolver: route.certResolver || 'letsencrypt'
              };
            }
          }

          // Build middlewares list for this route
          const routeMiddlewares = Array.isArray(route.middlewares) ? [...route.middlewares] : [];

          // Strip prefix middleware
          if (route.stripPrefix && route.pathPrefix) {
            const stripMwName = `strip-${routerName}`;
            config.http.middlewares[stripMwName] = {
              stripPrefix: {
                prefixes: [route.pathPrefix]
              }
            };
            routeMiddlewares.push(stripMwName);
          }

          // Custom headers middleware
          if (route.customHeaders && Object.keys(route.customHeaders).length > 0) {
            const headersMwName = `headers-${routerName}`;
            config.http.middlewares[headersMwName] = {
              headers: {
                customRequestHeaders: route.customHeaders
              }
            };
            routeMiddlewares.push(headersMwName);
          }

          // IP whitelist middleware
          if (route.ipWhitelist && route.ipWhitelist.length > 0) {
            const ipMwName = `ipwhitelist-${routerName}`;
            config.http.middlewares[ipMwName] = {
              ipAllowList: {
                sourceRange: route.ipWhitelist
              }
            };
            routeMiddlewares.push(ipMwName);
          }

          // Basic auth middleware
          if (route.basicAuth) {
            const authMwName = `basicauth-${routerName}`;
            config.http.middlewares[authMwName] = {
              basicAuth: {
                users: [route.basicAuth]
              }
            };
            routeMiddlewares.push(authMwName);
          }

          // WAF (Coraza) middleware - only for HTTP routes
          if (route.wafEnabled && route.type !== 'TCP' && route.type !== 'UDP') {
            const wafMwName = `waf-${routerName}`;
            const wafDirectives = this.generateWafDirectives(route);
            config.http.middlewares[wafMwName] = {
              plugin: {
                coraza: {
                  directives: wafDirectives
                }
              }
            };
            // WAF should be first in the chain for security
            routeMiddlewares.unshift(wafMwName);
          }

          // Add middlewares to router
          if (routeMiddlewares.length > 0) {
            config.http.routers[routerName].middlewares = routeMiddlewares;
          }

          // Service config with advanced options
          const serviceConfig = {
            loadBalancer: {}
          };

          // Check if route has a linked service with load balancer enabled
          const linkedService = route.service;
          if (linkedService?.loadBalancer && linkedService.backends?.length > 0) {
            // Use multiple backends from the service
            serviceConfig.loadBalancer.servers = linkedService.backends.map(backend => {
              const server = { url: backend.url };
              // Add weight for weighted load balancing
              if (linkedService.lbStrategy === 'WEIGHTED' && backend.weight) {
                server.weight = backend.weight;
              }
              return server;
            });

            // Pass host header setting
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

            // Health check configuration for Traefik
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
              flushInterval: '100ms'  // Important for WebSocket/SSE
            };
          }

          config.http.services[serviceName] = serviceConfig;
        }
      }
    }

    // Clean up empty sections (Traefik v3 doesn't accept empty definitions)
    if (Object.keys(config.http.routers).length === 0) {
      delete config.http.routers;
    }
    if (Object.keys(config.http.services).length === 0) {
      delete config.http.services;
    }
    if (Object.keys(config.http.middlewares).length === 0) {
      delete config.http.middlewares;
    }
    // Remove http section entirely if empty
    if (Object.keys(config.http).length === 0) {
      delete config.http;
    }
    // Clean up TCP section - check both routers and services
    if (Object.keys(config.tcp.routers).length === 0 && Object.keys(config.tcp.services).length === 0) {
      delete config.tcp;
    } else {
      // Remove empty sub-sections
      if (Object.keys(config.tcp.routers).length === 0) delete config.tcp.routers;
      if (Object.keys(config.tcp.services).length === 0) delete config.tcp.services;
    }
    // Clean up UDP section - check both routers and services
    if (Object.keys(config.udp.routers).length === 0 && Object.keys(config.udp.services).length === 0) {
      delete config.udp;
    } else {
      if (Object.keys(config.udp.routers).length === 0) delete config.udp.routers;
      if (Object.keys(config.udp.services).length === 0) delete config.udp.services;
    }
    if (config.tls.certificates.length === 0) {
      delete config.tls;
    }

    return config;
  }

  async deployInstance(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      include: { config: true, entryPoints: true }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    // Generate config first
    await this.generateConfig(instanceId);

    const configPath = path.join(this.configBasePath, instance.containerName);

    // Create docker-compose for this instance
    const composeContent = this.generateDockerCompose(instance, configPath);

    await fs.writeFile(
      path.join(configPath, 'docker-compose.yml'),
      yaml.dump(composeContent)
    );

    // Try to create/start container
    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length > 0) {
        const container = docker.getContainer(containers[0].Id);
        if (containers[0].State !== 'running') {
          await container.start();
        }
      } else {
        // Create new container
        await this.createContainer(instance, configPath);
      }

      return { success: true, message: 'Instance deployed' };
    } catch (error) {
      console.error('Deploy error:', error);
      throw new Error(`Failed to deploy: ${error.message}`);
    }
  }

  generateDockerCompose(instance, configPath) {
    // Host path for volume mounts
    const hostPath = path.join(this.hostConfigPath, instance.containerName);

    // Dispatchers with a parent don't expose ports to host (internal only)
    const isInternalOnly = instance.role === 'DISPATCHER' && instance.parentId;

    // Generate ports from entry points
    const ports = [];

    if (!isInternalOnly) {
      // Only expose ports for MASTER or standalone DISPATCHER
      if (instance.entryPoints && instance.entryPoints.length > 0) {
        for (const ep of instance.entryPoints) {
          if (ep.transport === 'UDP') {
            ports.push(`${ep.port}:${ep.port}/udp`);
          } else {
            ports.push(`${ep.port}:${ep.port}`);
          }
        }
      } else {
        // Fallback to legacy ports
        ports.push(`${instance.httpPort}:80`);
        ports.push(`${instance.httpsPort}:443`);
      }

      // Add dashboard port if configured
      if (instance.dashboardPort) {
        ports.push(`${instance.dashboardPort}:8080`);
      }
    }

    // Build environment variables for DNS challenge
    const environment = [];
    if (this._globalSettings?.acmeChallengeType === 'DNS' && this._ovhCredential) {
      // OVH credentials for DNS challenge - decrypt before passing to container
      environment.push(`OVH_ENDPOINT=${this._ovhCredential.endpoint || 'ovh-eu'}`);
      environment.push(`OVH_APPLICATION_KEY=${decrypt(this._ovhCredential.appKey)}`);
      environment.push(`OVH_APPLICATION_SECRET=${decrypt(this._ovhCredential.appSecret)}`);
      environment.push(`OVH_CONSUMER_KEY=${decrypt(this._ovhCredential.consumerKey)}`);
    }

    const serviceConfig = {
      image: 'traefik:latest',
      container_name: instance.containerName,
      restart: 'unless-stopped',
      // Expose internal port 80 for dispatchers (accessible via Docker network)
      // Note: Only port 80 needed - Master handles TLS termination, dispatchers receive HTTP
      expose: isInternalOnly ? ['80'] : undefined,
      ports: ports.length > 0 ? ports : undefined,
      environment: environment.length > 0 ? environment : undefined,
      volumes: [
        '/var/run/docker.sock:/var/run/docker.sock:ro',
        `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
        `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
        `${hostPath}/letsencrypt:/letsencrypt`,
        `${this.hostCertsPath}:/certs:ro`
      ],
      networks: ['traefik_network']
    };

    // Add Docker provider network if configured and different from traefik_network
    if (instance.dockerEnabled && instance.dockerNetwork && instance.dockerNetwork !== 'traefik_network') {
      serviceConfig.networks.push(instance.dockerNetwork);
    }

    // Remove undefined keys
    Object.keys(serviceConfig).forEach(key => {
      if (serviceConfig[key] === undefined) delete serviceConfig[key];
    });

    // Build networks configuration
    const networksConfig = {
      traefik_network: {
        external: true
      }
    };

    // Add Docker provider network if configured
    if (instance.dockerEnabled && instance.dockerNetwork && instance.dockerNetwork !== 'traefik_network') {
      networksConfig[instance.dockerNetwork] = {
        external: true
      };
    }

    return {
      version: '3.8',
      services: {
        [instance.containerName]: serviceConfig
      },
      networks: networksConfig
    };
  }

  async createContainer(instance, configPath) {
    // Host path for volume mounts
    const hostPath = path.join(this.hostConfigPath, instance.containerName);

    // Dispatchers with a parent don't expose ports to host (internal only)
    const isInternalOnly = instance.role === 'DISPATCHER' && instance.parentId;

    // Build exposed ports and port bindings
    const ExposedPorts = {};
    const PortBindings = {};

    if (isInternalOnly) {
      // Internal dispatchers only expose HTTP port within Docker network
      // They receive plain HTTP from Master (TLS is terminated by Master)
      ExposedPorts['80/tcp'] = {};
      // Note: 443 not needed - Master handles TLS termination
      // No PortBindings = no host port mapping
    } else if (instance.entryPoints && instance.entryPoints.length > 0) {
      for (const ep of instance.entryPoints) {
        const protocol = ep.transport === 'UDP' ? 'udp' : 'tcp';
        const portKey = `${ep.port}/${protocol}`;
        ExposedPorts[portKey] = {};
        PortBindings[portKey] = [{ HostPort: ep.port.toString() }];
      }
    } else {
      // Fallback to legacy ports for MASTER
      ExposedPorts['80/tcp'] = {};
      ExposedPorts['443/tcp'] = {};
      PortBindings['80/tcp'] = [{ HostPort: instance.httpPort.toString() }];
      PortBindings['443/tcp'] = [{ HostPort: instance.httpsPort.toString() }];
    }

    // Add dashboard port (only if not internal-only)
    if (instance.dashboardPort && !isInternalOnly) {
      ExposedPorts['8080/tcp'] = {};
      PortBindings['8080/tcp'] = [{ HostPort: instance.dashboardPort.toString() }];
    }

    // Build environment variables for DNS challenge - decrypt before passing to container
    const Env = [];
    if (this._globalSettings?.acmeChallengeType === 'DNS' && this._ovhCredential) {
      Env.push(`OVH_ENDPOINT=${this._ovhCredential.endpoint || 'ovh-eu'}`);
      Env.push(`OVH_APPLICATION_KEY=${decrypt(this._ovhCredential.appKey)}`);
      Env.push(`OVH_APPLICATION_SECRET=${decrypt(this._ovhCredential.appSecret)}`);
      Env.push(`OVH_CONSUMER_KEY=${decrypt(this._ovhCredential.consumerKey)}`);
    }

    const containerConfig = {
      Image: 'traefik:latest',
      name: instance.containerName,
      ExposedPorts,
      Env: Env.length > 0 ? Env : undefined,
      HostConfig: {
        Binds: [
          '/var/run/docker.sock:/var/run/docker.sock:ro',
          `${hostPath}/traefik.yml:/etc/traefik/traefik.yml:ro`,
          `${hostPath}/dynamic.yml:/etc/traefik/dynamic.yml:ro`,
          `${hostPath}/letsencrypt:/letsencrypt`,
          `${this.hostCertsPath}:/certs:ro`
        ],
        RestartPolicy: { Name: 'unless-stopped' },
        NetworkMode: 'traefik_network'
      }
    };

    // Only add PortBindings if not internal-only
    if (Object.keys(PortBindings).length > 0) {
      containerConfig.HostConfig.PortBindings = PortBindings;
    }

    const container = await docker.createContainer(containerConfig);

    await container.start();
    return container;
  }

  async stopInstance(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    try {
      const containers = await docker.listContainers({
        filters: { name: [instance.containerName] }
      });

      if (containers.length > 0) {
        const container = docker.getContainer(containers[0].Id);
        await container.stop();
      }

      return { success: true };
    } catch (error) {
      throw new Error(`Failed to stop: ${error.message}`);
    }
  }

  async startInstance(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length > 0) {
        const container = docker.getContainer(containers[0].Id);
        await container.start();
      } else {
        throw new Error('Container not found, deploy first');
      }

      return { success: true };
    } catch (error) {
      throw new Error(`Failed to start: ${error.message}`);
    }
  }

  async getInstanceStatus(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        return { status: 'NOT_DEPLOYED' };
      }

      const container = containers[0];
      return {
        status: container.State.toUpperCase(),
        containerId: container.Id,
        created: container.Created,
        ports: container.Ports
      };
    } catch (error) {
      return { status: 'ERROR', error: error.message };
    }
  }

  async updateInstance(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId },
      include: { config: true, entryPoints: true }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    const imageName = 'traefik:latest';

    try {
      // 1. Pull the latest image
      console.log(`Pulling latest image for ${instance.containerName}...`);
      await new Promise((resolve, reject) => {
        docker.pull(imageName, (err, stream) => {
          if (err) return reject(err);
          docker.modem.followProgress(stream, (err, output) => {
            if (err) return reject(err);
            resolve(output);
          });
        });
      });

      // 2. Find and stop the container
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        throw new Error('Container not found, deploy first');
      }

      const containerInfo = containers[0];
      const container = docker.getContainer(containerInfo.Id);

      // 3. Stop if running
      if (containerInfo.State === 'running') {
        console.log(`Stopping container ${instance.containerName}...`);
        await container.stop();
      }

      // 4. Remove the old container
      console.log(`Removing old container ${instance.containerName}...`);
      await container.remove();

      // 5. Regenerate config (this loads global settings and OVH credentials)
      console.log(`Regenerating config for ${instance.containerName}...`);
      await this.generateConfig(instanceId);

      // 6. Create new container with updated config and environment
      console.log(`Creating new container ${instance.containerName}...`);
      const configPath = path.join(this.configBasePath, instance.containerName);
      await this.createContainer(instance, configPath);

      // 7. Update status in database
      await prisma.traefikInstance.update({
        where: { id: instanceId },
        data: { status: 'RUNNING' }
      });

      console.log(`Container ${instance.containerName} updated successfully`);
      return {
        success: true,
        message: `Instance ${instance.name} updated to latest Traefik version`
      };
    } catch (error) {
      console.error('Update error:', error);

      // Try to update status to ERROR
      await prisma.traefikInstance.update({
        where: { id: instanceId },
        data: { status: 'ERROR' }
      }).catch(() => {});

      throw new Error(`Failed to update: ${error.message}`);
    }
  }

  async getTraefikVersion(instanceId) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        return { version: null, status: 'NOT_DEPLOYED' };
      }

      const containerInfo = containers[0];
      const container = docker.getContainer(containerInfo.Id);
      const inspect = await container.inspect();

      // Extract version from image tag
      const image = inspect.Config.Image;
      const imageInspect = await docker.getImage(image).inspect();

      // Get labels which often contain version info
      const labels = imageInspect.Config?.Labels || {};
      const version = labels['org.opencontainers.image.version'] ||
                      image.split(':')[1] ||
                      'unknown';

      return {
        version,
        image: inspect.Config.Image,
        imageId: inspect.Image,
        created: inspect.Created,
        status: containerInfo.State.toUpperCase()
      };
    } catch (error) {
      return { version: null, error: error.message };
    }
  }

  async getContainerLogs(instanceId, options = {}) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    const { tail = 100, since = 0 } = options;

    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        throw new Error('Container not deployed');
      }

      const container = docker.getContainer(containers[0].Id);
      const logs = await container.logs({
        stdout: true,
        stderr: true,
        tail,
        since,
        timestamps: true
      });

      // Parse the logs buffer - Docker adds 8-byte header per line
      const lines = [];
      let offset = 0;
      const buffer = Buffer.isBuffer(logs) ? logs : Buffer.from(logs);

      while (offset < buffer.length) {
        // First byte indicates stream type (1=stdout, 2=stderr)
        const streamType = buffer[offset];
        // Bytes 4-7 are the size (big-endian)
        const size = buffer.readUInt32BE(offset + 4);
        // Extract the actual log message
        const message = buffer.slice(offset + 8, offset + 8 + size).toString('utf8');

        if (message.trim()) {
          lines.push({
            type: streamType === 2 ? 'stderr' : 'stdout',
            message: message.trim()
          });
        }

        offset += 8 + size;
      }

      return lines;
    } catch (error) {
      throw new Error(`Failed to get logs: ${error.message}`);
    }
  }

  async streamContainerLogs(instanceId, onData, onError, onEnd) {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: instanceId }
    });

    if (!instance) {
      throw new Error('Instance not found');
    }

    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        throw new Error('Container not deployed');
      }

      const container = docker.getContainer(containers[0].Id);

      const stream = await container.logs({
        stdout: true,
        stderr: true,
        follow: true,
        tail: 50,
        timestamps: true
      });

      // Parse Docker stream format
      let buffer = Buffer.alloc(0);

      stream.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);

        // Process complete frames
        while (buffer.length >= 8) {
          const size = buffer.readUInt32BE(4);
          if (buffer.length < 8 + size) break;

          const streamType = buffer[0];
          const message = buffer.slice(8, 8 + size).toString('utf8').trim();

          if (message) {
            onData({
              type: streamType === 2 ? 'stderr' : 'stdout',
              message,
              timestamp: new Date().toISOString()
            });
          }

          buffer = buffer.slice(8 + size);
        }
      });

      stream.on('error', (err) => {
        onError(err);
      });

      stream.on('end', () => {
        onEnd();
      });

      // Return a function to stop the stream
      return () => {
        stream.destroy();
      };
    } catch (error) {
      throw new Error(`Failed to stream logs: ${error.message}`);
    }
  }

  /**
   * Auto-apply configuration for an instance
   * Called after modifications to domains, routes, etc.
   * Regenerates the config and marks the instance as clean
   */
  async autoApplyConfig(instanceId) {
    try {
      // Check if instance exists and is deployed
      const instance = await prisma.traefikInstance.findUnique({
        where: { id: instanceId },
        select: { id: true, name: true, status: true, containerName: true, parentId: true }
      });

      if (!instance) {
        console.warn(`[AutoApply] Instance ${instanceId} not found`);
        return { applied: false, reason: 'Instance not found' };
      }

      // Generate new config
      console.log(`[AutoApply] Regenerating config for ${instance.name}...`);
      await this.generateConfig(instanceId);

      // Mark as clean
      await prisma.traefikInstance.update({
        where: { id: instanceId },
        data: {
          configDirty: false,
          lastConfigAppliedAt: new Date()
        }
      });

      console.log(`[AutoApply] Config applied for ${instance.name}`);

      // If this instance has a parent, also regenerate parent's config
      // (because Master routes to children based on their domains)
      if (instance.parentId) {
        console.log(`[AutoApply] Also updating parent config...`);
        await this.autoApplyConfig(instance.parentId);
      }

      return { applied: true, instanceName: instance.name };
    } catch (error) {
      console.error(`[AutoApply] Error applying config for ${instanceId}:`, error);
      return { applied: false, error: error.message };
    }
  }

  /**
   * Auto-apply configuration for all dirty instances
   * Can be called periodically or after bulk operations
   */
  async autoApplyAllDirty() {
    try {
      const dirtyInstances = await prisma.traefikInstance.findMany({
        where: { configDirty: true },
        select: { id: true, name: true }
      });

      if (dirtyInstances.length === 0) {
        return { applied: 0, message: 'No dirty instances' };
      }

      console.log(`[AutoApply] Found ${dirtyInstances.length} dirty instances`);

      const results = [];
      for (const instance of dirtyInstances) {
        const result = await this.autoApplyConfig(instance.id);
        results.push({ ...result, id: instance.id });
      }

      const successCount = results.filter(r => r.applied).length;
      console.log(`[AutoApply] Applied ${successCount}/${dirtyInstances.length} configs`);

      return { applied: successCount, total: dirtyInstances.length, results };
    } catch (error) {
      console.error('[AutoApply] Error applying all configs:', error);
      return { applied: 0, error: error.message };
    }
  }

  /**
   * Get Docker-discovered routes from Traefik API
   * Queries the Traefik container's API to get routes from the Docker provider
   */
  async getDockerRoutes(containerName) {
    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [containerName] }
      });

      if (containers.length === 0) {
        throw new Error('Container not deployed');
      }

      const container = docker.getContainer(containers[0].Id);

      // NOTE: container.createExec is Dockerode API, NOT child_process
      const dockerExec = await container.createExec({
        Cmd: ['wget', '-qO-', 'http://localhost:8080/api/http/routers'],
        AttachStdout: true,
        AttachStderr: true
      });

      const stream = await dockerExec.start({ hijack: true, stdin: false });

      return new Promise((resolve, reject) => {
        let data = '';

        stream.on('data', (chunk) => {
          // Docker stream has 8-byte header per chunk
          if (chunk.length > 8) {
            data += chunk.slice(8).toString('utf8');
          }
        });

        stream.on('end', () => {
          try {
            // Parse JSON response
            const routers = JSON.parse(data);

            // Filter for Docker provider routes only
            const dockerRoutes = routers
              .filter(router => router.provider === 'docker')
              .map(router => ({
                name: router.name,
                rule: router.rule,
                service: router.service,
                entryPoints: router.entryPoints || [],
                status: router.status,
                tls: router.tls ? true : false,
                priority: router.priority
              }));

            resolve(dockerRoutes);
          } catch (parseError) {
            console.error('[getDockerRoutes] Parse error:', parseError, 'Data:', data);
            resolve([]);
          }
        });

        stream.on('error', (err) => {
          reject(err);
        });

        // Timeout after 5 seconds
        setTimeout(() => {
          resolve([]);
        }, 5000);
      });
    } catch (error) {
      console.error('[getDockerRoutes] Error:', error);
      throw new Error(`Failed to get Docker routes: ${error.message}`);
    }
  }

  /**
   * Generate WAF (Coraza) directives based on route configuration
   * @param {Object} route - Route with WAF settings
   * @returns {string[]} Array of SecRule directives
   */
  generateWafDirectives(route) {
    const directives = [];

    // Engine mode: On (block) or DetectionOnly (log only)
    const engineMode = route.wafMode === 'DETECT' ? 'DetectionOnly' : 'On';
    directives.push(`SecRuleEngine ${engineMode}`);

    // Request body access
    directives.push('SecRequestBodyAccess On');
    directives.push('SecRequestBodyLimit 13107200');
    directives.push('SecRequestBodyNoFilesLimit 131072');

    // Response body (disabled for performance)
    directives.push('SecResponseBodyAccess Off');

    // Basic protection rules (inline, no Include needed)
    const blockAction = route.wafMode === 'BLOCK' ? 'deny,status:403' : 'pass';

    // SQL Injection protection
    directives.push(`SecRule ARGS|ARGS_NAMES|REQUEST_COOKIES|REQUEST_COOKIES_NAMES|REQUEST_BODY|REQUEST_HEADERS|XML:/* "@rx (?i:(?:select|union|insert|update|delete|drop|alter|create|truncate)\\s)" "id:1001,phase:2,${blockAction},log,msg:'SQL Injection Attempt'"`);

    // XSS protection
    directives.push(`SecRule ARGS|ARGS_NAMES|REQUEST_COOKIES|REQUEST_COOKIES_NAMES|REQUEST_BODY "@rx (?i:<script[^>]*>|javascript:|on\\w+\\s*=)" "id:1002,phase:2,${blockAction},log,msg:'XSS Attempt'"`);

    // Path traversal protection
    directives.push(`SecRule REQUEST_URI|ARGS|ARGS_NAMES "@rx (?:\\.\\.[\\\\/]|[\\\\/]etc[\\\\/]passwd|[\\\\/]etc[\\\\/]shadow)" "id:1003,phase:2,${blockAction},log,msg:'Path Traversal Attempt'"`);

    // Command injection protection
    directives.push(`SecRule ARGS|ARGS_NAMES|REQUEST_BODY "@rx (?:;|\\||\\x60|\\$\\(|\\$\\{)" "id:1004,phase:2,${blockAction},log,msg:'Command Injection Attempt'"`);

    // Add stricter rules based on paranoia level
    const paranoiaLevel = this.getParanoiaLevel(route.wafLevel);

    if (paranoiaLevel >= 2) {
      // Additional checks for MEDIUM and above
      directives.push(`SecRule REQUEST_HEADERS:Content-Type "!@rx ^(application/x-www-form-urlencoded|multipart/form-data|text/xml|application/xml|application/json)" "id:1010,phase:1,${blockAction},log,msg:'Invalid Content-Type'"`);
    }

    if (paranoiaLevel >= 3) {
      // Additional checks for HIGH and above - block common scanners
      directives.push(`SecRule REQUEST_HEADERS:User-Agent "@rx (?i:nikto|sqlmap|nmap|masscan|zgrab)" "id:1020,phase:1,${blockAction},log,msg:'Scanner Detected'"`);
    }

    if (paranoiaLevel >= 4) {
      // PARANOID - very strict, may cause false positives
      directives.push(`SecRule ARGS|REQUEST_BODY "@rx [<>'\"]" "id:1030,phase:2,${blockAction},log,msg:'Suspicious Characters'"`);
    }

    // Add custom rules from user
    if (route.wafCustomRules && route.wafCustomRules.length > 0) {
      route.wafCustomRules.forEach(rule => {
        if (rule && rule.trim()) {
          directives.push(rule.trim());
        }
      });
    }

    return directives;
  }

  /**
   * Map WAF level to OWASP CRS paranoia level (1-4)
   */
  getParanoiaLevel(wafLevel) {
    const levels = {
      LOW: 1,
      MEDIUM: 2,
      HIGH: 3,
      PARANOID: 4
    };
    return levels[wafLevel] || 2;
  }

  /**
   * Map WAF level to anomaly score threshold
   * Lower = more strict, higher = more permissive
   */
  getAnomalyThreshold(wafLevel) {
    const thresholds = {
      LOW: 10,      // Very permissive
      MEDIUM: 5,    // Balanced
      HIGH: 3,      // Strict
      PARANOID: 1   // Block on first sign of attack
    };
    return thresholds[wafLevel] || 5;
  }
}

export default new TraefikService();
