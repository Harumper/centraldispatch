/**
 * Export Routes - IPAM Sub-Endpoints
 * Contains /ipam/containers, /ipam/services, /ipam/routes, /ipam/networks, /health
 */

import { Router } from 'express';
import Docker from 'dockerode';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { apiKeyAuth, requireScope } from '../../middleware/apiKeyAuth.js';
import { getDockerHostIp, transformPorts } from './ipamMain.js';
import { AuthenticatedRequest } from '../../types/api.js';

const router = Router();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// All export routes require API Key authentication
router.use(apiKeyAuth);

/**
 * GET /api/export/ipam/containers
 * Export only Docker containers with external port/IP info
 */
router.get('/ipam/containers', requireScope('export:read', 'export:containers'), async (req, res) => {
  try {
    const { network, label, running = 'true' } = req.query;
    const showAll = running !== 'true';

    const containers = await docker.listContainers({ all: showAll });
    const result = [];

    // Determine Docker host IP
    const dockerHostIp = getDockerHostIp();

    for (const container of containers) {
      const networks = container.NetworkSettings?.Networks || {};

      // Filter by network if specified
      const networkEntries = network
        ? Object.entries(networks).filter(([name]) => name === network)
        : Object.entries(networks);

      // Filter by label if specified
      if (label) {
        const [labelKey, labelValue] = (label as string).split('=');
        if (container.Labels[labelKey] !== labelValue) continue;
      }

      // Transform ports once per container
      const transformedPorts = transformPorts(container.Ports, dockerHostIp);

      for (const [networkName, networkInfo] of networkEntries) {
        if (networkInfo.IPAddress) {
          result.push({
            id: container.Id,
            shortId: container.Id.slice(0, 12),
            name: container.Names[0]?.replace(/^\//, ''),
            image: container.Image,
            state: container.State,
            status: container.Status,
            network: networkName,
            // Internal network info
            ipAddress: networkInfo.IPAddress,
            ipPrefixLen: networkInfo.IPPrefixLen || 24,
            macAddress: networkInfo.MacAddress || null,
            gateway: networkInfo.Gateway || null,
            // External access info
            hostIp: dockerHostIp,
            ports: transformedPorts,
            // Metadata
            labels: container.Labels || {}
          });
        }
      }
    }

    res.json({
      exportedAt: new Date().toISOString(),
      source: 'traefik-manager',
      dockerHostIp: dockerHostIp,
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
        backends: { include: { backend: true } },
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
      backends: svc.backends.map(j => ({
        url: `${j.protocol}://${j.backend.host}:${j.port}`,
        host: j.backend.host,
        port: j.port,
        protocol: j.protocol,
        healthy: j.healthy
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

    const where: Prisma.RouteWhereInput = {};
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
        name: (req as AuthenticatedRequest).apiKey?.name,
        scopes: (req as AuthenticatedRequest).apiKey?.scopes
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: (error as Error).message
    });
  }
});

export default router;
