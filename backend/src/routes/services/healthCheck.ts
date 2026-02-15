import { Router } from 'express';
import net from 'net';
import { ServiceStatus, Service } from '@prisma/client';
import prisma from '../../config/database.js';

/**
 * Check if a TCP port is open (lightest check)
 * @param {string} host
 * @param {number} port
 * @param {number} timeout - ms
 * @returns {Promise<{online: boolean, responseTime: number}>}
 */
export async function checkTcpConnection(host: string, port: number, timeout = 3000) {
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
async function performHealthCheck(service: Service) {
  const { host, port, protocol, healthEndpoint, healthCheckMethod } = service;

  // Skip if health check disabled
  if (healthCheckMethod === 'NONE') {
    return { status: 'UNKNOWN', responseTime: null };
  }

  // TCP connection check (lightest)
  if (healthCheckMethod === 'TCP' || service.type === 'TCP' || service.type === 'UDP') {
    const result = await checkTcpConnection(host!, port!) as { online: boolean; responseTime: number | null };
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
        status: status as ServiceStatus,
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

// Check health of all services
router.post('/health/all', async (req, res) => {
  try {
    const services = await prisma.service.findMany();

    // Run checks in parallel for better performance
    const checks = await Promise.all(
      services.map(async (service) => {
        const { status, responseTime } = await performHealthCheck(service);

        await prisma.service.update({
          where: { id: service.id },
          data: { status: status as ServiceStatus, lastCheckedAt: new Date() }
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
