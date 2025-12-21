import { Router } from 'express';
import net from 'net';
import prisma from '../config/database.js';
import { logAudit, AuditAction } from '../utils/audit.js';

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
        routes: {
          include: {
            domain: { select: { id: true, name: true, certificateType: true } }
          }
        },
        _count: {
          select: { routes: true }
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
      positionY
    } = req.body;

    if (!name || !host) {
      return res.status(400).json({ error: 'name and host are required' });
    }

    const service = await prisma.service.create({
      data: {
        name,
        description,
        host,
        port: port || 80,
        type: type || 'HTTP',
        protocol: protocol || 'http',
        healthEndpoint,
        healthCheckMethod: healthCheckMethod || 'TCP',
        healthCheckInterval: healthCheckInterval || 60,
        tags: tags || [],
        environment,
        positionX: positionX || 0,
        positionY: positionY || 0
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

    const previous = await prisma.service.findUnique({ where: { id } });

    const service = await prisma.service.update({
      where: { id },
      data: {
        name: updates.name,
        description: updates.description,
        host: updates.host,
        port: updates.port,
        type: updates.type,
        protocol: updates.protocol,
        healthEndpoint: updates.healthEndpoint,
        healthCheckMethod: updates.healthCheckMethod,
        healthCheckInterval: updates.healthCheckInterval,
        tags: updates.tags,
        environment: updates.environment,
        status: updates.status,
        positionX: updates.positionX,
        positionY: updates.positionY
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

export default router;
