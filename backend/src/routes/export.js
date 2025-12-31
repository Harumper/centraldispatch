/**
 * Export Routes for External Integrations (GridIPAM, etc.)
 * These endpoints are protected by API Key authentication
 */

import { Router } from 'express';
import Docker from 'dockerode';
import prisma from '../config/database.js';
import { apiKeyAuth, requireScope } from '../middleware/apiKeyAuth.js';

const router = Router();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// All export routes require API Key authentication
router.use(apiKeyAuth);

/**
 * GET /api/export/ipam
 * Main endpoint for GridIPAM integration
 * Returns all containers, services, and routes with their IPs
 */
router.get('/ipam', requireScope('export:read'), async (req, res) => {
  try {
    const result = {
      exportedAt: new Date().toISOString(),
      source: 'traefik-manager',
      version: '1.0',
      instanceId: process.env.INSTANCE_ID || 'default',
      containers: [],
      services: [],
      routes: [],
      networks: []
    };

    // 1. Get Docker containers with their IPs
    const containers = await docker.listContainers({ all: false });

    for (const container of containers) {
      const networks = container.NetworkSettings?.Networks || {};

      for (const [networkName, networkInfo] of Object.entries(networks)) {
        if (networkInfo.IPAddress) {
          result.containers.push({
            id: container.Id,
            shortId: container.Id.slice(0, 12),
            name: container.Names[0]?.replace(/^\//, '') || container.Id.slice(0, 12),
            image: container.Image,
            state: container.State,
            status: container.Status,
            network: networkName,
            ipAddress: networkInfo.IPAddress,
            ipPrefixLen: networkInfo.IPPrefixLen || 24,
            macAddress: networkInfo.MacAddress || null,
            gateway: networkInfo.Gateway || null,
            networkId: networkInfo.NetworkID || null,
            labels: container.Labels || {},
            created: new Date(container.Created * 1000).toISOString(),
            ports: container.Ports?.map(p => ({
              privatePort: p.PrivatePort,
              publicPort: p.PublicPort,
              type: p.Type
            })) || []
          });
        }
      }
    }

    // 2. Get services from database
    const dbServices = await prisma.service.findMany({
      include: {
        backends: true,
        routes: {
          include: {
            domain: true
          }
        }
      }
    });

    for (const svc of dbServices) {
      const serviceData = {
        id: svc.id,
        name: svc.name,
        description: svc.description,
        type: svc.type,
        status: svc.status,
        // Legacy single backend
        host: svc.host,
        port: svc.port,
        protocol: svc.protocol,
        // Load balancer config
        loadBalancer: svc.loadBalancer,
        lbStrategy: svc.lbStrategy,
        // Backends for load balancing
        backends: svc.backends.map(b => ({
          url: b.url,
          weight: b.weight,
          healthy: b.healthy
        })),
        // Associated routes
        routes: svc.routes.map(r => ({
          id: r.id,
          name: r.name,
          domain: r.domain?.name,
          subdomain: r.subdomain,
          fullHost: r.subdomain === '@'
            ? r.domain?.name
            : `${r.subdomain}.${r.domain?.name}`
        })),
        tags: svc.tags,
        environment: svc.environment,
        lastCheckedAt: svc.lastCheckedAt
      };

      result.services.push(serviceData);
    }

    // 3. Get routes from database
    const dbRoutes = await prisma.route.findMany({
      include: {
        domain: true,
        service: true
      }
    });

    for (const route of dbRoutes) {
      result.routes.push({
        id: route.id,
        name: route.name,
        type: route.type,
        enabled: route.enabled,
        domain: route.domain?.name,
        subdomain: route.subdomain,
        fullHost: route.subdomain === '@'
          ? route.domain?.name
          : `${route.subdomain}.${route.domain?.name}`,
        pathPrefix: route.pathPrefix,
        serviceUrl: route.serviceUrl,
        serviceName: route.service?.name || route.serviceName,
        tlsEnabled: route.tlsEnabled,
        certResolver: route.certResolver,
        priority: route.priority
      });
    }

    // 4. Get Docker networks
    const dockerNetworks = await docker.listNetworks();

    for (const network of dockerNetworks) {
      // Skip system networks
      if (['bridge', 'host', 'none'].includes(network.Name)) continue;

      const subnet = network.IPAM?.Config?.[0]?.Subnet;
      const gateway = network.IPAM?.Config?.[0]?.Gateway;

      if (subnet) {
        result.networks.push({
          id: network.Id,
          name: network.Name,
          driver: network.Driver,
          scope: network.Scope,
          subnet: subnet,
          gateway: gateway || null,
          internal: network.Internal || false,
          attachable: network.Attachable || false,
          labels: network.Labels || {}
        });
      }
    }

    // Stats summary
    result.stats = {
      totalContainers: result.containers.length,
      totalServices: result.services.length,
      totalRoutes: result.routes.length,
      totalNetworks: result.networks.length,
      uniqueIps: [...new Set(result.containers.map(c => c.ipAddress))].length,
      runningContainers: result.containers.filter(c => c.state === 'running').length
    };

    res.json(result);
  } catch (error) {
    console.error('Export IPAM error:', error);
    res.status(500).json({
      error: 'Failed to export data',
      details: error.message
    });
  }
});

/**
 * GET /api/export/ipam/containers
 * Export only Docker containers
 */
router.get('/ipam/containers', requireScope('export:read', 'export:containers'), async (req, res) => {
  try {
    const { network, label, running = 'true' } = req.query;
    const showAll = running !== 'true';

    const containers = await docker.listContainers({ all: showAll });
    const result = [];

    for (const container of containers) {
      const networks = container.NetworkSettings?.Networks || {};

      // Filter by network if specified
      const networkEntries = network
        ? Object.entries(networks).filter(([name]) => name === network)
        : Object.entries(networks);

      // Filter by label if specified
      if (label) {
        const [labelKey, labelValue] = label.split('=');
        if (container.Labels[labelKey] !== labelValue) continue;
      }

      for (const [networkName, networkInfo] of networkEntries) {
        if (networkInfo.IPAddress) {
          result.push({
            id: container.Id,
            shortId: container.Id.slice(0, 12),
            name: container.Names[0]?.replace(/^\//, ''),
            image: container.Image,
            state: container.State,
            network: networkName,
            ipAddress: networkInfo.IPAddress,
            ipPrefixLen: networkInfo.IPPrefixLen || 24,
            macAddress: networkInfo.MacAddress || null,
            gateway: networkInfo.Gateway || null,
            labels: container.Labels || {}
          });
        }
      }
    }

    res.json({
      exportedAt: new Date().toISOString(),
      count: result.length,
      filters: { network, label, running },
      containers: result
    });
  } catch (error) {
    console.error('Export containers error:', error);
    res.status(500).json({ error: 'Failed to export containers' });
  }
});

/**
 * GET /api/export/ipam/services
 * Export only Traefik services
 */
router.get('/ipam/services', requireScope('export:read', 'export:services'), async (req, res) => {
  try {
    const services = await prisma.service.findMany({
      include: {
        backends: true,
        routes: {
          include: { domain: true }
        }
      }
    });

    const result = services.map(svc => ({
      id: svc.id,
      name: svc.name,
      description: svc.description,
      type: svc.type,
      status: svc.status,
      host: svc.host,
      port: svc.port,
      protocol: svc.protocol,
      loadBalancer: svc.loadBalancer,
      backends: svc.backends.map(b => ({
        url: b.url,
        healthy: b.healthy
      })),
      routes: svc.routes.map(r => ({
        name: r.name,
        host: r.subdomain === '@' ? r.domain?.name : `${r.subdomain}.${r.domain?.name}`
      }))
    }));

    res.json({
      exportedAt: new Date().toISOString(),
      count: result.length,
      services: result
    });
  } catch (error) {
    console.error('Export services error:', error);
    res.status(500).json({ error: 'Failed to export services' });
  }
});

/**
 * GET /api/export/ipam/routes
 * Export only Traefik routes
 */
router.get('/ipam/routes', requireScope('export:read', 'export:routes'), async (req, res) => {
  try {
    const { enabled } = req.query;

    const where = {};
    if (enabled !== undefined) {
      where.enabled = enabled === 'true';
    }

    const routes = await prisma.route.findMany({
      where,
      include: {
        domain: true,
        service: true
      }
    });

    const result = routes.map(route => ({
      id: route.id,
      name: route.name,
      type: route.type,
      enabled: route.enabled,
      domain: route.domain?.name,
      subdomain: route.subdomain,
      fullHost: route.subdomain === '@'
        ? route.domain?.name
        : `${route.subdomain}.${route.domain?.name}`,
      pathPrefix: route.pathPrefix,
      serviceUrl: route.serviceUrl,
      serviceName: route.service?.name,
      tlsEnabled: route.tlsEnabled
    }));

    res.json({
      exportedAt: new Date().toISOString(),
      count: result.length,
      routes: result
    });
  } catch (error) {
    console.error('Export routes error:', error);
    res.status(500).json({ error: 'Failed to export routes' });
  }
});

/**
 * GET /api/export/ipam/networks
 * Export Docker networks
 */
router.get('/ipam/networks', requireScope('export:read', 'export:networks'), async (req, res) => {
  try {
    const { includeSystem = 'false' } = req.query;

    const networks = await docker.listNetworks();
    const systemNetworks = ['bridge', 'host', 'none'];

    const result = networks
      .filter(n => includeSystem === 'true' || !systemNetworks.includes(n.Name))
      .map(network => ({
        id: network.Id,
        name: network.Name,
        driver: network.Driver,
        scope: network.Scope,
        subnet: network.IPAM?.Config?.[0]?.Subnet || null,
        gateway: network.IPAM?.Config?.[0]?.Gateway || null,
        ipRange: network.IPAM?.Config?.[0]?.IPRange || null,
        internal: network.Internal || false,
        attachable: network.Attachable || false,
        labels: network.Labels || {}
      }));

    res.json({
      exportedAt: new Date().toISOString(),
      count: result.length,
      networks: result
    });
  } catch (error) {
    console.error('Export networks error:', error);
    res.status(500).json({ error: 'Failed to export networks' });
  }
});

/**
 * GET /api/export/health
 * Health check endpoint (also requires API key)
 */
router.get('/health', async (req, res) => {
  try {
    // Test Docker connection
    await docker.ping();

    // Test database connection
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      docker: 'connected',
      database: 'connected',
      apiKey: {
        name: req.apiKey.name,
        scopes: req.apiKey.scopes
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

export default router;
