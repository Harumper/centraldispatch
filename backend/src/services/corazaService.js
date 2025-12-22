import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import prisma from '../config/database.js';

const docker = new Docker({ socketPath: '/var/run/docker.sock' });

class CorazaService {
  constructor() {
    this.configBasePath = process.env.CORAZA_CONFIG_PATH || '/app/coraza-instances';
    this.hostConfigPath = process.env.HOST_CORAZA_CONFIG_PATH || '/docker_server/traefik_manager/coraza-instances';
  }

  getContainerName(dispatcher) {
    return `coraza-${dispatcher.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  }

  generateCaddyfile(dispatcher, upstreamUrl) {
    const wafMode = dispatcher.wafMode === 'DETECT' ? 'DetectionOnly' : 'On';
    const paranoiaLevel = this.getParanoiaLevel(dispatcher.wafLevel);
    const anomalyThreshold = this.getAnomalyThreshold(dispatcher.wafLevel);
    const blockAction = dispatcher.wafMode === 'BLOCK' ? 'deny,status:403' : 'pass';

    return `{
    order coraza_waf first
    admin off
}

:8080 {
    coraza_waf {
        directives \`
            SecRuleEngine ${wafMode}
            SecRequestBodyAccess On
            SecRequestBodyLimit 13107200
            SecResponseBodyAccess Off

            # Paranoia level
            SecAction "id:900000,phase:1,pass,t:none,nolog,setvar:tx.blocking_paranoia_level=${paranoiaLevel}"
            SecAction "id:900110,phase:1,pass,t:none,nolog,setvar:tx.inbound_anomaly_score_threshold=${anomalyThreshold}"

            # SQL Injection
            SecRule ARGS|ARGS_NAMES|REQUEST_BODY "@rx (?i:(?:select|union|insert|update|delete|drop|alter|create|truncate)\\\\s)" "id:1001,phase:2,${blockAction},log,msg:'SQL Injection'"

            # XSS
            SecRule ARGS|ARGS_NAMES|REQUEST_BODY "@rx (?i:<script|javascript:|on\\\\w+=)" "id:1002,phase:2,${blockAction},log,msg:'XSS Attempt'"

            # Path Traversal
            SecRule REQUEST_URI|ARGS "@rx \\\\.\\\\.\\\\/|etc\\\\/passwd" "id:1003,phase:2,${blockAction},log,msg:'Path Traversal'"

            # Command Injection
            SecRule ARGS|REQUEST_BODY "@rx [;|\\x60$]" "id:1004,phase:2,${blockAction},log,msg:'Command Injection'"
        \`
    }

    reverse_proxy ${upstreamUrl} {
        header_up X-Forwarded-For {remote_host}
        header_up X-Real-IP {remote_host}
        header_up X-WAF-Protected "true"
    }

    log {
        output stdout
        format console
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

  async deploy(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId },
      include: { parent: true }
    });

    if (!dispatcher) throw new Error('Dispatcher not found');
    if (dispatcher.role !== 'DISPATCHER') throw new Error('WAF only for DISPATCHER');
    if (!dispatcher.wafEnabled) throw new Error('WAF not enabled');

    const containerName = this.getContainerName(dispatcher);
    const configPath = path.join(this.configBasePath, containerName);

    await fs.mkdir(configPath, { recursive: true });

    const upstreamUrl = `${dispatcher.containerName}:80`;
    const caddyfile = this.generateCaddyfile(dispatcher, upstreamUrl);
    await fs.writeFile(path.join(configPath, 'Caddyfile'), caddyfile);

    try {
      const existing = docker.getContainer(containerName);
      const info = await existing.inspect();
      if (info.State.Running) {
        await existing.restart();
      } else {
        await existing.start();
      }
    } catch (err) {
      if (err.statusCode === 404) {
        await this.createContainer(dispatcher, containerName, configPath);
      } else {
        throw err;
      }
    }

    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: containerName }
    });

    console.log(`[CorazaService] Deployed ${containerName}`);
    return { success: true, containerName };
  }

  async createContainer(dispatcher, containerName, configPath) {
    const hostPath = path.join(this.hostConfigPath, containerName);
    const networkName = dispatcher.parent?.dockerNetwork || 'traefik_default';

    const container = await docker.createContainer({
      Image: 'corazawaf/coraza-caddy:latest',
      name: containerName,
      Hostname: containerName,
      Labels: {
        'traefik-manager': 'coraza-waf',
        'traefik-manager.dispatcher': dispatcher.name,
        'traefik-manager.dispatcher.id': dispatcher.id
      },
      ExposedPorts: { '8080/tcp': {} },
      HostConfig: {
        Binds: [`${hostPath}/Caddyfile:/etc/caddy/Caddyfile:ro`],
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

    try {
      const container = docker.getContainer(dispatcher.wafContainerName);
      await container.stop().catch(() => {});
      await container.remove();
    } catch (err) {
      if (err.statusCode !== 404) throw err;
    }

    await prisma.traefikInstance.update({
      where: { id: dispatcherId },
      data: { wafContainerName: null }
    });

    console.log(`[CorazaService] Undeployed ${dispatcher.wafContainerName}`);
    return { success: true };
  }

  async getStatus(dispatcherId) {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: dispatcherId }
    });

    if (!dispatcher?.wafContainerName) {
      return { enabled: false, status: 'NOT_DEPLOYED' };
    }

    try {
      const container = docker.getContainer(dispatcher.wafContainerName);
      const info = await container.inspect();
      return {
        enabled: dispatcher.wafEnabled,
        status: info.State.Running ? 'RUNNING' : 'STOPPED',
        containerName: dispatcher.wafContainerName,
        mode: dispatcher.wafMode,
        level: dispatcher.wafLevel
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
      return { logs: logs.toString('utf8') };
    } catch (err) {
      return { logs: '', error: err.message };
    }
  }
}

export default new CorazaService();
