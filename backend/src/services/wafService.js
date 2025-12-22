import Docker from 'dockerode';
import prisma from '../config/database.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * WAF Service - NGINX + ModSecurity v3 + OWASP CRS
 *
 * Architecture:
 * - 1 WAF container per dispatcher
 * - Master Traefik → WAF → Dispatcher Traefik → Service
 * - WAF applies global protection with configurable paranoia levels
 */
class WafService {
  constructor() {
    // Use registry image (built by GitLab CI)
    this.wafImage = process.env.WAF_IMAGE || 'registry.example.com/your-org/centraldispatch/waf:latest';
  }

  getContainerName(dispatcher) {
    return `waf-${dispatcher.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  }

  /**
   * Convert WAF level to paranoia level
   */
  getParanoiaLevel(wafLevel) {
    const levels = { LOW: 1, MEDIUM: 2, HIGH: 3, PARANOID: 4 };
    return levels[wafLevel] || 2;
  }

  /**
   * Convert WAF level to anomaly thresholds
   */
  getAnomalyThresholds(wafLevel) {
    const thresholds = {
      LOW: { inbound: 10, outbound: 8 },
      MEDIUM: { inbound: 5, outbound: 4 },
      HIGH: { inbound: 3, outbound: 2 },
      PARANOID: { inbound: 1, outbound: 1 }
    };
    return thresholds[wafLevel] || thresholds.MEDIUM;
  }

  /**
   * Convert WAF mode to ModSecurity rule engine setting
   */
  getModSecRuleEngine(wafMode) {
    return wafMode === 'BLOCK' ? 'On' : 'DetectionOnly';
  }

  /**
   * Deploy WAF container for a dispatcher
   */
  async deploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId },
      include: { parent: true }
    });

    if (!dispatcher) throw new Error('Dispatcher not found');
    if (dispatcher.role !== 'DISPATCHER') throw new Error('WAF only for DISPATCHER');
    if (!dispatcher.wafEnabled) throw new Error('WAF not enabled on dispatcher');

    const containerName = this.getContainerName(dispatcher);
    // Use dispatcher's network, then parent's network, then default to traefik_network
    const networkName = dispatcher.dockerNetwork || dispatcher.parent?.dockerNetwork || 'traefik_network';

    // Backend is the dispatcher Traefik
    const backendUrl = `http://${dispatcher.containerName}:80`;

    // WAF configuration from dispatcher settings
    const paranoia = this.getParanoiaLevel(dispatcher.wafLevel);
    const thresholds = this.getAnomalyThresholds(dispatcher.wafLevel);
    const ruleEngine = this.getModSecRuleEngine(dispatcher.wafMode);

    console.log(`[WafService] Deploying ${containerName} for ${dispatcher.name}`);
    console.log(`[WafService] Mode: ${ruleEngine}, Paranoia: ${paranoia}, Backend: ${backendUrl}`);

    // Check if container already exists
    try {
      const existing = docker.getContainer(containerName);
      const info = await existing.inspect();

      // Container exists - check if settings changed
      const currentEnv = info.Config.Env || [];
      const currentParanoia = currentEnv.find(e => e.startsWith('PARANOIA='))?.split('=')[1];
      const currentMode = currentEnv.find(e => e.startsWith('MODSEC_RULE_ENGINE='))?.split('=')[1];

      if (currentParanoia !== String(paranoia) || currentMode !== ruleEngine) {
        // Settings changed - recreate container
        console.log(`[WafService] Settings changed, recreating container...`);
        await existing.stop().catch(() => {});
        await existing.remove();
        await this.createContainer(dispatcher, containerName, networkName, backendUrl);
      } else if (!info.State.Running) {
        // Just start if not running
        await existing.start();
        console.log(`[WafService] Started existing ${containerName}`);
      } else {
        console.log(`[WafService] Container ${containerName} already running with correct settings`);
      }
    } catch (err) {
      if (err.statusCode === 404) {
        // Container doesn't exist - create it
        await this.createContainer(dispatcher, containerName, networkName, backendUrl);
        console.log(`[WafService] Created and started ${containerName}`);
      } else {
        throw err;
      }
    }

    // Update dispatcher with WAF container name
    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: containerName }
    });

    // Get route count for response
    const routes = await this.getRoutesForDispatcher(dispatcherId);
    const routesProtected = routes.filter(r =>
      r.wafEnabled === true || (r.wafEnabled === null && dispatcher.wafEnabled)
    ).length;

    return {
      success: true,
      containerName,
      routesTotal: routes.length,
      routesProtected
    };
  }

  /**
   * Create WAF container with environment configuration
   */
  async createContainer(dispatcher, containerName, networkName, backendUrl) {
    const imageName = this.wafImage;

    // WAF configuration
    const paranoia = this.getParanoiaLevel(dispatcher.wafLevel);
    const thresholds = this.getAnomalyThresholds(dispatcher.wafLevel);
    const ruleEngine = this.getModSecRuleEngine(dispatcher.wafMode);

    // Pull image if not present
    try {
      await docker.getImage(imageName).inspect();
      console.log(`[WafService] Image ${imageName} already exists`);
    } catch (err) {
      if (err.statusCode === 404) {
        console.log(`[WafService] Pulling image ${imageName}...`);
        await new Promise((resolve, reject) => {
          docker.pull(imageName, (err, stream) => {
            if (err) return reject(err);
            docker.modem.followProgress(stream, (err, output) => {
              if (err) return reject(err);
              console.log(`[WafService] Image ${imageName} pulled successfully`);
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
        'traefik-manager': 'waf',
        'traefik-manager.type': 'nginx-modsecurity',
        'traefik-manager.dispatcher': dispatcher.name,
        'traefik-manager.dispatcher.id': dispatcher.id
      },
      Env: [
        `BACKEND=${backendUrl}`,
        `PORT=8080`,
        `MODSEC_RULE_ENGINE=${ruleEngine}`,
        `PARANOIA=${paranoia}`,
        `BLOCKING_PARANOIA=${paranoia}`,
        `ANOMALY_INBOUND=${thresholds.inbound}`,
        `ANOMALY_OUTBOUND=${thresholds.outbound}`,
        `MAX_FILE_SIZE=10485760`
      ],
      ExposedPorts: { '8080/tcp': {} },
      HostConfig: {
        NetworkMode: networkName,
        RestartPolicy: { Name: 'unless-stopped' }
      }
    });

    await container.start();
    return container;
  }

  /**
   * Undeploy WAF container
   */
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
      console.log(`[WafService] Removed container ${containerName}`);
    } catch (err) {
      if (err.statusCode !== 404) throw err;
    }

    // Update database
    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: null }
    });

    console.log(`[WafService] Undeployed ${containerName}`);
    return { success: true };
  }

  /**
   * Redeploy WAF container (when settings change)
   */
  async redeploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafEnabled) {
      return { success: false, error: 'WAF not enabled' };
    }

    return this.deploy(dispatcherId);
  }

  /**
   * Get WAF status for a dispatcher
   */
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
        routesProtected
      };
    } catch (err) {
      if (err.statusCode === 404) {
        return { enabled: dispatcher.wafEnabled, status: 'NOT_FOUND' };
      }
      throw err;
    }
  }

  /**
   * Get WAF container logs
   */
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

      // Clean up Docker log format
      const logString = logs.toString('utf8')
        .replace(/[\x00-\x08]/g, '')
        .split('\n')
        .filter(line => line.trim())
        .join('\n');

      return { logs: logString };
    } catch (err) {
      return { logs: '', error: err.message };
    }
  }

  /**
   * Fetch all routes for a dispatcher
   */
  async getRoutesForDispatcher(dispatcherId) {
    const domains = await prisma.domain.findMany({
      where: { traefikId: dispatcherId },
      include: {
        routes: {
          where: { enabled: true },
          include: { domain: true }
        }
      }
    });

    const routes = [];
    for (const domain of domains) {
      routes.push(...domain.routes);
    }
    return routes;
  }

  /**
   * List all WAF containers
   */
  async listContainers() {
    try {
      const containers = await docker.listContainers({
        all: true,
        filters: {
          label: ['traefik-manager=waf']
        }
      });

      return containers.map(c => ({
        id: c.Id.substring(0, 12),
        name: c.Names[0].replace('/', ''),
        state: c.State,
        status: c.Status,
        dispatcherId: c.Labels['traefik-manager.dispatcher.id'],
        dispatcherName: c.Labels['traefik-manager.dispatcher']
      }));
    } catch (err) {
      console.error('[WafService] Error listing containers:', err.message);
      return [];
    }
  }
}

export default new WafService();
