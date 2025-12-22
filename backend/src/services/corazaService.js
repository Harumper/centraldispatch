import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import prisma from '../config/database.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

class CorazaService {
  constructor() {
    this.configBasePath = process.env.CORAZA_CONFIG_PATH || '/app/coraza-instances';
    this.hostConfigPath = process.env.HOST_CORAZA_CONFIG_PATH || '/docker_server/traefik_manager/coraza-instances';
    // Use registry image if available, fallback to public image
    this.wafImage = process.env.WAF_IMAGE || 'registry.example.com/your-org/centraldispatch/waf:latest';
  }

  getContainerName(dispatcher) {
    return `coraza-${dispatcher.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  }

  /**
   * Generate WAF rules block for a specific configuration
   */
  generateWafRules(mode, level, ruleIdBase = 1000) {
    const wafMode = mode === 'DETECT' ? 'DetectionOnly' : 'On';
    const paranoiaLevel = this.getParanoiaLevel(level);
    const anomalyThreshold = this.getAnomalyThreshold(level);
    const blockAction = mode === 'BLOCK' ? 'deny,status:403' : 'pass';

    return `
            SecRuleEngine ${wafMode}
            SecRequestBodyAccess On
            SecRequestBodyLimit 13107200
            SecResponseBodyAccess Off

            # Paranoia level
            SecAction "id:${ruleIdBase}000,phase:1,pass,t:none,nolog,setvar:tx.blocking_paranoia_level=${paranoiaLevel}"
            SecAction "id:${ruleIdBase}110,phase:1,pass,t:none,nolog,setvar:tx.inbound_anomaly_score_threshold=${anomalyThreshold}"

            # SQL Injection
            SecRule ARGS|ARGS_NAMES|REQUEST_BODY "@rx (?i:(?:select|union|insert|update|delete|drop|alter|create|truncate)\\\\s)" "id:${ruleIdBase}001,phase:2,${blockAction},log,msg:'SQL Injection'"

            # XSS
            SecRule ARGS|ARGS_NAMES|REQUEST_BODY "@rx (?i:<script|javascript:|on\\\\w+=)" "id:${ruleIdBase}002,phase:2,${blockAction},log,msg:'XSS Attempt'"

            # Path Traversal
            SecRule REQUEST_URI|ARGS "@rx \\\\.\\\\.\\\\/|etc\\\\/passwd" "id:${ruleIdBase}003,phase:2,${blockAction},log,msg:'Path Traversal'"

            # Command Injection
            SecRule ARGS|REQUEST_BODY "@rx [;|\\x60$]" "id:${ruleIdBase}004,phase:2,${blockAction},log,msg:'Command Injection'"`;
  }

  /**
   * Generate Caddyfile with per-route WAF rules
   *
   * Architecture:
   * - Dispatcher WAF settings = default for all routes
   * - Route WAF settings = override per route
   */
  generateCaddyfile(dispatcher, routes, upstreamUrl) {
    const routeBlocks = [];
    let ruleIdBase = 1;

    // Group routes by their WAF configuration
    const routesWithWaf = [];
    const routesWithoutWaf = [];

    for (const route of routes) {
      // Determine effective WAF settings for this route
      // Route settings override dispatcher defaults (with null fallback)
      const effectiveWafEnabled = route.wafEnabled !== null ? route.wafEnabled : dispatcher.wafEnabled;
      // Use route settings if wafEnabled, fallback to dispatcher if null
      const effectiveWafMode = (route.wafEnabled && route.wafMode) ? route.wafMode : dispatcher.wafMode;
      const effectiveWafLevel = (route.wafEnabled && route.wafLevel) ? route.wafLevel : dispatcher.wafLevel;

      if (effectiveWafEnabled) {
        routesWithWaf.push({
          ...route,
          effectiveMode: effectiveWafMode,
          effectiveLevel: effectiveWafLevel
        });
      } else {
        routesWithoutWaf.push(route);
      }
    }

    // Generate matchers and handlers for routes WITH WAF
    for (const route of routesWithWaf) {
      const matcherName = `route_${ruleIdBase}`;
      const host = route.subdomain === '@'
        ? route.domain.name
        : `${route.subdomain}.${route.domain.name}`;

      // Build matcher condition
      let matcherCondition = `host ${host}`;
      if (route.pathPrefix) {
        matcherCondition += ` path ${route.pathPrefix}*`;
      }

      const wafRules = this.generateWafRules(route.effectiveMode, route.effectiveLevel, ruleIdBase);

      routeBlocks.push(`
    # Route: ${host}${route.pathPrefix || ''} - WAF ${route.effectiveMode} / ${route.effectiveLevel}
    @${matcherName} ${matcherCondition}
    handle @${matcherName} {
        coraza_waf {
            directives \`${wafRules}
            \`
        }
        reverse_proxy ${upstreamUrl} {
            header_up X-Forwarded-For {remote_host}
            header_up X-Real-IP {remote_host}
            header_up X-WAF-Protected "true"
            header_up X-WAF-Mode "${route.effectiveMode}"
            header_up X-WAF-Level "${route.effectiveLevel}"
        }
    }`);

      ruleIdBase++;
    }

    // Generate matchers for routes WITHOUT WAF (bypass)
    for (const route of routesWithoutWaf) {
      const matcherName = `bypass_${ruleIdBase}`;
      const host = route.subdomain === '@'
        ? route.domain.name
        : `${route.subdomain}.${route.domain.name}`;

      let matcherCondition = `host ${host}`;
      if (route.pathPrefix) {
        matcherCondition += ` path ${route.pathPrefix}*`;
      }

      routeBlocks.push(`
    # Route: ${host}${route.pathPrefix || ''} - WAF DISABLED
    @${matcherName} ${matcherCondition}
    handle @${matcherName} {
        reverse_proxy ${upstreamUrl} {
            header_up X-Forwarded-For {remote_host}
            header_up X-Real-IP {remote_host}
            header_up X-WAF-Protected "false"
        }
    }`);

      ruleIdBase++;
    }

    // Default handler: apply dispatcher-level WAF settings
    let defaultHandler;
    if (dispatcher.wafEnabled) {
      const defaultWafRules = this.generateWafRules(dispatcher.wafMode, dispatcher.wafLevel, 900);
      defaultHandler = `
    # Default: Apply dispatcher WAF settings (${dispatcher.wafMode} / ${dispatcher.wafLevel})
    handle {
        coraza_waf {
            directives \`${defaultWafRules}
            \`
        }
        reverse_proxy ${upstreamUrl} {
            header_up X-Forwarded-For {remote_host}
            header_up X-Real-IP {remote_host}
            header_up X-WAF-Protected "true"
            header_up X-WAF-Mode "${dispatcher.wafMode}"
            header_up X-WAF-Level "${dispatcher.wafLevel}"
        }
    }`;
    } else {
      defaultHandler = `
    # Default: No WAF (dispatcher WAF disabled)
    handle {
        reverse_proxy ${upstreamUrl} {
            header_up X-Forwarded-For {remote_host}
            header_up X-Real-IP {remote_host}
            header_up X-WAF-Protected "false"
        }
    }`;
    }

    return `{
    order coraza_waf first
    admin off
}

:8080 {
    # Health check endpoint (no WAF)
    handle /health {
        respond "OK" 200
    }
${routeBlocks.join('\n')}
${defaultHandler}

    log {
        output stdout
        format json
    }
}
`;
  }

  getParanoiaLevel(wafLevel) {
    const levels = { LOW: 1, MEDIUM: 2, HIGH: 3, PARANOID: 4 };
    return levels[wafLevel] || 2;
  }

  getAnomalyThreshold(wafLevel) {
    const thresholds = { LOW: 10, MEDIUM: 5, HIGH: 3, PARANOID: 1 };
    return thresholds[wafLevel] || 5;
  }

  /**
   * Fetch all routes for a dispatcher (through its domains)
   */
  async getRoutesForDispatcher(dispatcherId) {
    // Get all domains assigned to this dispatcher
    const domains = await prisma.domain.findMany({
      where: { traefikId: dispatcherId },
      include: {
        routes: {
          where: { enabled: true },
          include: {
            domain: true
          }
        }
      }
    });

    // Flatten routes from all domains
    const routes = [];
    for (const domain of domains) {
      routes.push(...domain.routes);
    }

    return routes;
  }

  async deploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId },
      include: { parent: true }
    });

    if (!dispatcher) throw new Error('Dispatcher not found');
    if (dispatcher.role !== 'DISPATCHER') throw new Error('WAF only for DISPATCHER');
    if (!dispatcher.wafEnabled) throw new Error('WAF not enabled on dispatcher');

    // Fetch all routes for this dispatcher
    const routes = await this.getRoutesForDispatcher(dispatcherId);
    console.log(`[CorazaService] Found ${routes.length} routes for dispatcher ${dispatcher.name}`);

    const containerName = this.getContainerName(dispatcher);
    const configPath = path.join(this.configBasePath, containerName);

    // Create config directory
    await fs.mkdir(configPath, { recursive: true });

    // Generate Caddyfile with per-route rules
    const upstreamUrl = `${dispatcher.containerName}:80`;
    const caddyfile = this.generateCaddyfile(dispatcher, routes, upstreamUrl);
    await fs.writeFile(path.join(configPath, 'Caddyfile'), caddyfile);

    console.log(`[CorazaService] Generated Caddyfile for ${containerName}`);

    // Start or restart container
    try {
      const existing = docker.getContainer(containerName);
      const info = await existing.inspect();
      if (info.State.Running) {
        await existing.restart();
        console.log(`[CorazaService] Restarted ${containerName}`);
      } else {
        await existing.start();
        console.log(`[CorazaService] Started ${containerName}`);
      }
    } catch (err) {
      if (err.statusCode === 404) {
        await this.createContainer(dispatcher, containerName, configPath);
        console.log(`[CorazaService] Created and started ${containerName}`);
      } else {
        throw err;
      }
    }

    // Update dispatcher with WAF container name
    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: containerName }
    });

    // Count routes with WAF protection (explicit wafEnabled OR using dispatcher default)
    const routesProtected = routes.filter(r =>
      r.wafEnabled === true || (r.wafEnabled === null && dispatcher.wafEnabled)
    ).length;

    console.log(`[CorazaService] Deployed ${containerName} with ${routesProtected}/${routes.length} routes protected`);
    return {
      success: true,
      containerName,
      routesTotal: routes.length,
      routesProtected
    };
  }

  async createContainer(dispatcher, containerName, configPath) {
    const hostPath = path.join(this.hostConfigPath, containerName);
    const networkName = dispatcher.parent?.dockerNetwork || 'traefik_default';
    const imageName = this.wafImage;

    // Pull image if not present
    try {
      await docker.getImage(imageName).inspect();
      console.log(`[CorazaService] Image ${imageName} already exists`);
    } catch (err) {
      if (err.statusCode === 404) {
        console.log(`[CorazaService] Pulling image ${imageName}...`);
        await new Promise((resolve, reject) => {
          docker.pull(imageName, (err, stream) => {
            if (err) return reject(err);
            docker.modem.followProgress(stream, (err, output) => {
              if (err) return reject(err);
              console.log(`[CorazaService] Image ${imageName} pulled successfully`);
              resolve(output);
            });
          });
        });
      } else {
        throw err;
      }
    }

    const container = await docker.createContainer({
      Image: imageName,
      name: containerName,
      Hostname: containerName,
      Labels: {
        'traefik-manager': 'coraza-waf',
        'traefik-manager.dispatcher': dispatcher.name,
        'traefik-manager.dispatcher.id': dispatcher.id
      },
      ExposedPorts: { '8080/tcp': {} },
      HostConfig: {
        // Mount the entire config directory to avoid file vs directory issues
        Binds: [`${hostPath}:/etc/caddy:ro`],
        NetworkMode: networkName,
        RestartPolicy: { Name: 'unless-stopped' }
      }
    });

    await container.start();
    return container;
  }

  async undeploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafContainerName) {
      return { success: true };
    }

    const containerName = dispatcher.wafContainerName;

    // Stop and remove container
    try {
      const container = docker.getContainer(containerName);
      await container.stop().catch(() => {});
      await container.remove();
    } catch (err) {
      if (err.statusCode !== 404) throw err;
    }

    // Clean up config directory
    try {
      const configPath = path.join(this.configBasePath, containerName);
      await fs.rm(configPath, { recursive: true, force: true });
      console.log(`[CorazaService] Cleaned up config directory ${configPath}`);
    } catch (err) {
      console.error(`[CorazaService] Failed to cleanup config:`, err.message);
    }

    // Update database
    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: null }
    });

    console.log(`[CorazaService] Undeployed ${containerName}`);
    return { success: true };
  }

  /**
   * Redeploy WAF container (useful when routes change)
   */
  async redeploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafEnabled) {
      return { success: false, error: 'WAF not enabled' };
    }

    // If container exists, just regenerate config and restart
    if (dispatcher.wafContainerName) {
      return this.deploy(dispatcherId);
    }

    return { success: false, error: 'WAF container not deployed' };
  }

  async getStatus(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafContainerName) {
      return { enabled: dispatcher?.wafEnabled || false, status: 'NOT_DEPLOYED' };
    }

    try {
      const container = docker.getContainer(dispatcher.wafContainerName);
      const info = await container.inspect();

      // Get routes info
      const routes = await this.getRoutesForDispatcher(dispatcherId);
      const routesWithOverride = routes.filter(r => r.wafEnabled === true).length;
      const routesWithWafDisabled = routes.filter(r => r.wafEnabled === false).length;
      // Routes protected = those with wafEnabled OR (no explicit setting AND dispatcher has WAF enabled)
      const routesProtected = routes.filter(r =>
        r.wafEnabled === true || (r.wafEnabled === null && dispatcher.wafEnabled)
      ).length;

      return {
        enabled: dispatcher.wafEnabled,
        status: info.State.Running ? 'RUNNING' : 'STOPPED',
        containerName: dispatcher.wafContainerName,
        mode: dispatcher.wafMode,
        level: dispatcher.wafLevel,
        routesTotal: routes.length,
        routesProtected,
        routesWithOverride,
        routesWithWafDisabled
      };
    } catch (err) {
      if (err.statusCode === 404) {
        return { enabled: dispatcher.wafEnabled, status: 'NOT_FOUND' };
      }
      throw err;
    }
  }

  async getLogs(dispatcherId, lines = 100) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafContainerName) return { logs: '' };

    try {
      const container = docker.getContainer(dispatcher.wafContainerName);
      const logs = await container.logs({
        stdout: true,
        stderr: true,
        tail: lines,
        timestamps: true
      });

      // Clean up Docker log format (remove header bytes)
      const logString = logs.toString('utf8')
        .replace(/[\x00-\x08]/g, '')  // Remove control characters
        .split('\n')
        .filter(line => line.trim())
        .join('\n');

      return { logs: logString };
    } catch (err) {
      return { logs: '', error: err.message };
    }
  }
}

export default new CorazaService();
