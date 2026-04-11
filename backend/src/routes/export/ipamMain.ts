/**
 * Export Routes - IPAM Main Endpoint
 * Contains the primary GET /ipam endpoint and shared helper functions
 */

import { Router } from 'express';
import Docker from 'dockerode';
import { networkInterfaces } from 'os';
import prisma from '../../config/database.js';
import { apiKeyAuth, requireScope } from '../../middleware/apiKeyAuth.js';

const router = Router();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

/**
 * Get the Docker host IP address
 * Priority: DOCKER_HOST_IP env var > first non-internal IPv4 > gateway IP
 */
export function getDockerHostIp(fallbackGateway = null) {
  // 1. Check environment variable
  if (process.env.DOCKER_HOST_IP) {
    return process.env.DOCKER_HOST_IP;
  }

  // 2. Try to get from network interfaces (first non-internal IPv4)
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]!) {
      // Skip internal and non-IPv4
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }

  // 3. Fallback to gateway if provided
  return fallbackGateway || '0.0.0.0';
}

/**
 * Transform Docker port mappings to GridIPAM format
 * Adds hostIp and renames fields for clarity
 */
export function transformPorts(dockerPorts: Docker.Port[] | undefined, defaultHostIp: string) {
  if (!dockerPorts || !Array.isArray(dockerPorts)) {
    return [];
  }

  return dockerPorts
    .filter((p: Docker.Port) => p.PublicPort) // Only include ports that are actually mapped to host
    .map((p: Docker.Port) => ({
      hostPort: p.PublicPort,
      containerPort: p.PrivatePort,
      protocol: p.Type || 'tcp',
      hostIp: p.IP || defaultHostIp || '0.0.0.0'
    }));
}

// All export routes require API Key authentication
router.use(apiKeyAuth);

/**
 * GET /api/export/ipam
 * Main endpoint for GridIPAM integration
 * Returns all containers, services, and routes with their IPs
 */
router.get('/ipam', requireScope('export:read'), async (req, res) => {
  try {
    const containerEntries: Record<string, unknown>[] = [];
    const serviceEntries: Record<string, unknown>[] = [];
    const routeEntries: Record<string, unknown>[] = [];
    const networkEntries: Record<string, unknown>[] = [];

    // 1. Get Docker containers with their IPs
    const dockerContainers = await docker.listContainers({ all: false });

    // Determine Docker host IP (for external access)
    const dockerHostIp = getDockerHostIp();

    for (const container of dockerContainers) {
      const networks = container.NetworkSettings?.Networks || {};

      // Transform ports once per container (same ports for all networks)
      const transformedPorts = transformPorts(container.Ports, dockerHostIp);

      for (const [networkName, networkInfo] of Object.entries(networks)) {
        if (networkInfo.IPAddress) {
          containerEntries.push({
            id: container.Id,
            shortId: container.Id.slice(0, 12),
            name: container.Names[0]?.replace(/^\//, '') || container.Id.slice(0, 12),
            image: container.Image,
            state: container.State,
            status: container.Status,
            network: networkName,
            // Internal network info
            ipAddress: networkInfo.IPAddress,
            ipPrefixLen: networkInfo.IPPrefixLen || 24,
            macAddress: networkInfo.MacAddress || null,
            gateway: networkInfo.Gateway || null,
            networkId: networkInfo.NetworkID || null,
            // External access info (Docker host)
            hostIp: dockerHostIp,
            ports: transformedPorts,
            // Metadata
            labels: container.Labels || {},
            created: new Date(container.Created * 1000).toISOString()
          });
        }
      }
    }

    // 2. Get services from database
    const dbServices = await prisma.service.findMany({
      include: {
        backends: { include: { backend: true } },
        routes: {
          include: {
            domain: true
          }
        }
      }
    });

    for (const svc of dbServices) {
      serviceEntries.push({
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
        backends: svc.backends.map(j => ({
          url: `${j.protocol}://${j.backend.host}:${j.port}`,
          host: j.backend.host,
          port: j.port,
          protocol: j.protocol,
          weight: j.weight,
          healthy: j.healthy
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
      });
    }

    // 3. Get routes from database
    const dbRoutes = await prisma.route.findMany({
      include: {
        domain: true,
        service: true
      }
    });

    for (const route of dbRoutes) {
      routeEntries.push({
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
        networkEntries.push({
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
    const allPorts = containerEntries.flatMap((c) => (c.ports as Record<string, unknown>[]) || []);

    const result: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      source: 'traefik-manager',
      version: '1.0',
      instanceId: process.env.INSTANCE_ID || 'default',
      containers: containerEntries,
      services: serviceEntries,
      routes: routeEntries,
      networks: networkEntries,
      stats: {
        totalContainers: containerEntries.length,
        totalServices: serviceEntries.length,
        totalRoutes: routeEntries.length,
        totalNetworks: networkEntries.length,
        uniqueIps: [...new Set(containerEntries.map((c) => c.ipAddress as string))].length,
        runningContainers: containerEntries.filter((c) => c.state === 'running').length,
        // External port stats
        totalExposedPorts: allPorts.length,
        uniqueHostPorts: [...new Set(allPorts.map((p) => p.hostPort as number))].length
      },
      dockerHostIp
    };

    res.json(result);
  } catch (error) {
    console.error('Export IPAM error:', error);
    res.status(500).json({
      error: 'Failed to export data',
      details: (error as Error).message
    });
  }
});

export default router;
