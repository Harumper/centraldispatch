import { Router } from 'express';
import net from 'net';
import prisma from '../config/database.js';
import { logAudit, AuditAction } from '../utils/audit.js';
import traefikService from '../services/traefikService.js';

/**
 * Auto-apply Traefik config for all instances using this service
 * Finds all routes linked to the service, then their domains, then their Traefik instances
 */
async function autoApplyForService(serviceId) {
  try {
    // Find all routes using this service
    const routes = await prisma.route.findMany({
      where: { serviceId },
      include: {
        domain: {
          select: { traefikId: true }
        }
      }
    });

    // Collect unique Traefik instance IDs
    const traefikIds = [...new Set(
      routes
        .filter(r => r.domain?.traefikId)
        .map(r => r.domain.traefikId)
    )];

    // Auto-apply config for each instance
    for (const traefikId of traefikIds) {
      console.log(`[Service Update] Auto-applying config for Traefik instance ${traefikId}`);
      await traefikService.autoApplyConfig(traefikId);
    }

    return traefikIds.length;
  } catch (err) {
    console.error('[Service Update] Auto-apply failed:', err.message);
    return 0;
  }
}

/**
 * Check if a TCP port is open (lightest check)
 * @param {string} host
 * @param {number} port
 * @param {number} timeout - ms
 * @returns {Promise<{online: boolean, responseTime: number}>}
 */
async function checkTcpConnection(host, port, timeout = 3000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();

    socket.setTimeout(timeout);

    socket.on('connect', () => {
      const responseTime = Date.now() - start;
      socket.destroy();
      resolve({ online: true, responseTime });
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve({ online: false, responseTime: null });
    });

    socket.on('error', () => {
      socket.destroy();
      resolve({ online: false, responseTime: null });
    });

    socket.connect(port, host);
  });
}

/**
 * Perform health check based on method
 * @param {Object} service
 * @returns {Promise<{status: string, responseTime: number|null}>}
 */
async function performHealthCheck(service) {
  const { host, port, protocol, healthEndpoint, healthCheckMethod } = service;

  // Skip if health check disabled
  if (healthCheckMethod === 'NONE') {
    return { status: 'UNKNOWN', responseTime: null };
  }

  // TCP connection check (lightest)
  if (healthCheckMethod === 'TCP' || service.type === 'TCP' || service.type === 'UDP') {
    const result = await checkTcpConnection(host, port);
    return {
      status: result.online ? 'ONLINE' : 'OFFLINE',
      responseTime: result.responseTime
    };
  }

  // HTTP HEAD or GET check
  const url = `${protocol}://${host}:${port}${healthEndpoint || '/'}`;
  const method = healthCheckMethod === 'HEAD' ? 'HEAD' : 'GET';

  try {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(url, {
      method,
      signal: controller.signal,
      // Don't follow redirects for HEAD to avoid extra requests
      redirect: method === 'HEAD' ? 'manual' : 'follow'
    });

    clearTimeout(timeout);
    const responseTime = Date.now() - start;

    // Consider 2xx, 3xx as online
    const online = response.status >= 200 && response.status < 400;
    return {
      status: online ? 'ONLINE' : 'OFFLINE',
      responseTime
    };
  } catch (e) {
    return { status: 'OFFLINE', responseTime: null };
  }
}

const router = Router();

// Get all services
router.get('/', async (req, res) => {
  try {
    const { status, environment } = req.query;

    const where = {};
    if (status) where.status = status;
    if (environment) where.environment = environment;

    const services = await prisma.service.findMany({
      where,
      include: {
        backends: {
          orderBy: { weight: 'desc' }
        },
        routes: {
          include: {
            domain: { select: { id: true, name: true, certificateType: true } }
          }
        },
        _count: {
          select: { routes: true, backends: true }
        }
      },
      orderBy: { name: 'asc' }
    });

    res.json(services);
  } catch (error) {
    console.error('Error fetching services:', error);
    res.status(500).json({ error: 'Failed to fetch services' });
  }
});

// Get service by ID
router.get('/:id', async (req, res) => {
  try {
    const service = await prisma.service.findUnique({
      where: { id: req.params.id },
      include: {
        backends: {
          orderBy: { weight: 'desc' }
        },
        routes: {
          include: {
            domain: { select: { id: true, name: true } }
          }
        }
      }
    });

    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    res.json(service);
  } catch (error) {
    console.error('Error fetching service:', error);
    res.status(500).json({ error: 'Failed to fetch service' });
  }
});

// Create service
router.post('/', async (req, res) => {
  try {
    const {
      name,
      description,
      host,
      port,
      type,
      protocol,
      healthEndpoint,
      healthCheckMethod,
      healthCheckInterval,
      tags,
      environment,
      positionX,
      positionY,
      // Load balancer settings
      loadBalancer,
      lbStrategy,
      lbStickySessions,
      lbCookieName,
      lbHealthCheck,
      lbHealthPath,
      lbHealthInterval,
      lbHealthTimeout,
      lbPassHostHeader,
      backends
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'name is required' });
    }

    // If not using load balancer, host is required
    if (!loadBalancer && !host) {
      return res.status(400).json({ error: 'host is required for non-load-balanced services' });
    }

    // If using load balancer, at least one backend is required
    if (loadBalancer && (!backends || backends.length === 0)) {
      return res.status(400).json({ error: 'At least one backend is required for load-balanced services' });
    }

    const service = await prisma.service.create({
      data: {
        name,
        description,
        host: loadBalancer ? null : host,
        port: loadBalancer ? null : (port || 80),
        type: type || 'HTTP',
        protocol: protocol || 'http',
        healthEndpoint,
        healthCheckMethod: healthCheckMethod || 'TCP',
        healthCheckInterval: healthCheckInterval || 60,
        tags: tags || [],
        environment,
        positionX: positionX || 0,
        positionY: positionY || 0,
        // Load balancer settings
        loadBalancer: loadBalancer || false,
        lbStrategy: lbStrategy || 'ROUND_ROBIN',
        lbStickySessions: lbStickySessions || false,
        lbCookieName: lbCookieName || null,
        lbHealthCheck: lbHealthCheck !== false,
        lbHealthPath: lbHealthPath || null,
        lbHealthInterval: lbHealthInterval || '10s',
        lbHealthTimeout: lbHealthTimeout || '3s',
        lbPassHostHeader: lbPassHostHeader !== false,
        // Create backends if load balancer is enabled
        backends: loadBalancer && backends ? {
          create: backends.map(b => ({
            url: b.url,
            weight: b.weight || 1
          }))
        } : undefined
      },
      include: {
        backends: true
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: 'SERVICE',
      resourceType: 'Service',
      resourceId: service.id,
      resourceName: service.name,
      newState: service,
      userId: req.session?.user?.id
    });

    res.status(201).json(service);
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Service with this host:port already exists' });
    }
    console.error('Error creating service:', error);
    res.status(500).json({ error: 'Failed to create service' });
  }
});

// Update service
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.service.findUnique({
      where: { id },
      include: { backends: true }
    });

    // Handle backends update if provided
    if (updates.backends !== undefined) {
      // Delete existing backends
      await prisma.serviceBackend.deleteMany({
        where: { serviceId: id }
      });

      // Create new backends if load balancer is enabled
      if (updates.loadBalancer && updates.backends && updates.backends.length > 0) {
        await prisma.serviceBackend.createMany({
          data: updates.backends.map(b => ({
            serviceId: id,
            url: b.url,
            weight: b.weight || 1
          }))
        });
      }
    }

    const service = await prisma.service.update({
      where: { id },
      data: {
        name: updates.name,
        description: updates.description,
        host: updates.loadBalancer ? null : updates.host,
        port: updates.loadBalancer ? null : updates.port,
        type: updates.type,
        protocol: updates.protocol,
        healthEndpoint: updates.healthEndpoint,
        healthCheckMethod: updates.healthCheckMethod,
        healthCheckInterval: updates.healthCheckInterval,
        tags: updates.tags,
        environment: updates.environment,
        status: updates.status,
        positionX: updates.positionX,
        positionY: updates.positionY,
        // Load balancer settings
        loadBalancer: updates.loadBalancer,
        lbStrategy: updates.lbStrategy,
        lbStickySessions: updates.lbStickySessions,
        lbCookieName: updates.lbCookieName,
        lbHealthCheck: updates.lbHealthCheck,
        lbHealthPath: updates.lbHealthPath,
        lbHealthInterval: updates.lbHealthInterval,
        lbHealthTimeout: updates.lbHealthTimeout,
        lbPassHostHeader: updates.lbPassHostHeader
      },
      include: {
        backends: true
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: 'SERVICE',
      resourceType: 'Service',
      resourceId: service.id,
      resourceName: service.name,
      previousState: previous,
      newState: service,
      userId: req.session?.user?.id
    });

    // Auto-apply Traefik config for all instances using this service
    autoApplyForService(id).catch(err => {
      console.error('[Service Update] Auto-apply failed:', err);
    });

    res.json(service);
  } catch (error) {
    console.error('Error updating service:', error);
    res.status(500).json({ error: 'Failed to update service' });
  }
});

// Update service position
router.patch('/:id/position', async (req, res) => {
  try {
    const { id } = req.params;
    const { positionX, positionY } = req.body;

    const service = await prisma.service.update({
      where: { id },
      data: { positionX, positionY }
    });

    res.json(service);
  } catch (error) {
    console.error('Error updating position:', error);
    res.status(500).json({ error: 'Failed to update position' });
  }
});

// Check service health
router.post('/:id/health', async (req, res) => {
  try {
    const { id } = req.params;

    const service = await prisma.service.findUnique({ where: { id } });
    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    // Perform health check based on configured method
    const { status, responseTime } = await performHealthCheck(service);

    // Update service status
    await prisma.service.update({
      where: { id },
      data: {
        status,
        lastCheckedAt: new Date()
      }
    });

    res.json({
      status,
      responseTime,
      method: service.healthCheckMethod || 'TCP',
      checkedAt: new Date()
    });
  } catch (error) {
    console.error('Error checking health:', error);
    res.status(500).json({ error: 'Failed to check health' });
  }
});

// Delete service
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const service = await prisma.service.findUnique({
      where: { id },
      include: { routes: true }
    });

    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    // Unlink routes first
    await prisma.route.updateMany({
      where: { serviceId: id },
      data: { serviceId: null }
    });

    await prisma.service.delete({ where: { id } });

    await logAudit({
      action: AuditAction.DELETE,
      category: 'SERVICE',
      resourceType: 'Service',
      resourceId: id,
      resourceName: service.name,
      previousState: service,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting service:', error);
    res.status(500).json({ error: 'Failed to delete service' });
  }
});

// Check health of all services
router.post('/health/all', async (req, res) => {
  try {
    const services = await prisma.service.findMany();
    const results = [];

    // Run checks in parallel for better performance
    const checks = await Promise.all(
      services.map(async (service) => {
        const { status, responseTime } = await performHealthCheck(service);

        await prisma.service.update({
          where: { id: service.id },
          data: { status, lastCheckedAt: new Date() }
        });

        return {
          id: service.id,
          name: service.name,
          status,
          responseTime,
          method: service.healthCheckMethod || 'TCP'
        };
      })
    );

    res.json(checks);
  } catch (error) {
    console.error('Error checking all health:', error);
    res.status(500).json({ error: 'Failed to check health' });
  }
});

// ===========================================
// Service Backend Management (for Load Balancing)
// ===========================================

// Add backend to service
router.post('/:id/backends', async (req, res) => {
  try {
    const { id } = req.params;
    const { url, weight } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'Backend URL is required' });
    }

    const service = await prisma.service.findUnique({ where: { id } });
    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    if (!service.loadBalancer) {
      return res.status(400).json({ error: 'Service must have load balancer enabled to add backends' });
    }

    const backend = await prisma.serviceBackend.create({
      data: {
        serviceId: id,
        url,
        weight: weight || 1
      }
    });

    // Auto-apply Traefik config for all instances using this service
    autoApplyForService(id).catch(err => {
      console.error('[Backend Add] Auto-apply failed:', err);
    });

    res.status(201).json(backend);
  } catch (error) {
    console.error('Error adding backend:', error);
    res.status(500).json({ error: 'Failed to add backend' });
  }
});

// Update backend
router.put('/:id/backends/:backendId', async (req, res) => {
  try {
    const { id } = req.params;
    const { backendId } = req.params;
    const { url, weight } = req.body;

    const backend = await prisma.serviceBackend.update({
      where: { id: backendId },
      data: {
        url,
        weight
      }
    });

    // Auto-apply Traefik config for all instances using this service
    autoApplyForService(id).catch(err => {
      console.error('[Backend Update] Auto-apply failed:', err);
    });

    res.json(backend);
  } catch (error) {
    console.error('Error updating backend:', error);
    res.status(500).json({ error: 'Failed to update backend' });
  }
});

// Delete backend
router.delete('/:id/backends/:backendId', async (req, res) => {
  try {
    const { id, backendId } = req.params;

    // Check minimum backends requirement
    const backendCount = await prisma.serviceBackend.count({
      where: { serviceId: id }
    });

    if (backendCount <= 1) {
      return res.status(400).json({ error: 'Cannot delete the last backend. Disable load balancer first.' });
    }

    await prisma.serviceBackend.delete({
      where: { id: backendId }
    });

    // Auto-apply Traefik config for all instances using this service
    autoApplyForService(id).catch(err => {
      console.error('[Backend Delete] Auto-apply failed:', err);
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting backend:', error);
    res.status(500).json({ error: 'Failed to delete backend' });
  }
});

// Check health of all backends for a service
router.post('/:id/backends/health', async (req, res) => {
  try {
    const { id } = req.params;

    const service = await prisma.service.findUnique({
      where: { id },
      include: { backends: true }
    });

    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    if (!service.loadBalancer || service.backends.length === 0) {
      return res.json({ message: 'No backends to check', backends: [] });
    }

    const results = await Promise.all(
      service.backends.map(async (backend) => {
        try {
          // Parse URL to get host and port
          const url = new URL(backend.url);
          const host = url.hostname;
          const port = parseInt(url.port) || (url.protocol === 'https:' ? 443 : 80);

          const { online, responseTime } = await checkTcpConnection(host, port);

          // Update backend health status
          await prisma.serviceBackend.update({
            where: { id: backend.id },
            data: {
              healthy: online,
              lastHealthCheck: new Date(),
              healthError: online ? null : 'Connection failed'
            }
          });

          return {
            id: backend.id,
            url: backend.url,
            healthy: online,
            responseTime,
            checkedAt: new Date()
          };
        } catch (e) {
          await prisma.serviceBackend.update({
            where: { id: backend.id },
            data: {
              healthy: false,
              lastHealthCheck: new Date(),
              healthError: e.message
            }
          });

          return {
            id: backend.id,
            url: backend.url,
            healthy: false,
            error: e.message,
            checkedAt: new Date()
          };
        }
      })
    );

    res.json({ backends: results });
  } catch (error) {
    console.error('Error checking backends health:', error);
    res.status(500).json({ error: 'Failed to check backends health' });
  }
});

export default router;
