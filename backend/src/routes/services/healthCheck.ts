import { Router } from 'express';
import net from 'net';
import { execFile } from 'child_process';
import { ServiceStatus, Service, ServiceBackend } from '@prisma/client';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';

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

const VALID_HOST_REGEX = /^[a-zA-Z0-9.\-]+$/;

/**
 * ICMP ping check
 */
function checkIcmpPing(host: string, timeout = 3): Promise<{ online: boolean; responseTime: number | null }> {
  return new Promise((resolve) => {
    if (!VALID_HOST_REGEX.test(host)) {
      console.warn(`[HealthCheck] Invalid host for ICMP ping: ${host}`);
      resolve({ online: false, responseTime: null });
      return;
    }
    const start = Date.now();
    execFile('ping', ['-c', '1', '-W', String(timeout), host], (error) => {
      if (error) {
        resolve({ online: false, responseTime: null });
      } else {
        resolve({ online: true, responseTime: Date.now() - start });
      }
    });
  });
}

/**
 * Perform health check based on method.
 * Supports TCP, HTTP HEAD, HTTP GET, ICMP ping, and NONE (disabled).
 */
export async function performHealthCheck(
  service: Service,
  preloadedBackends?: ServiceBackend[]
): Promise<{ status: string; responseTime: number | null }> {
  const { host, port, protocol, healthEndpoint, healthCheckMethod } = service;

  if (healthCheckMethod === 'NONE') {
    return { status: 'UNKNOWN', responseTime: null };
  }

  // Use pre-loaded backends if provided, otherwise query (single-service check)
  const backends = preloadedBackends ?? await prisma.serviceBackend.findMany({ where: { serviceId: service.id } });

  // Safely parse backend URL (may not have protocol prefix)
  let targetHost = host;
  let targetPort = port;
  if (backends.length > 0) {
    try {
      const backendUrl = backends[0].url.includes('://') ? backends[0].url : `http://${backends[0].url}`;
      const parsed = new URL(backendUrl);
      targetHost = parsed.hostname;
      targetPort = parseInt(parsed.port) || 80;
    } catch {
      console.warn(`[HealthCheck] Invalid backend URL: ${backends[0].url}, falling back to host:port`);
    }
  }

  if (!targetHost) return { status: 'UNKNOWN', responseTime: null };

  // SSRF protection: block cloud metadata endpoints
  const BLOCKED_HOSTS = ['169.254.169.254', 'metadata.google.internal'];
  if (BLOCKED_HOSTS.includes(targetHost)) {
    console.warn(`[HealthCheck] Blocked SSRF attempt to ${targetHost}`);
    return { status: 'UNKNOWN', responseTime: null };
  }

  // ICMP ping — only if explicitly configured
  if (healthCheckMethod === 'ICMP') {
    const result = await checkIcmpPing(targetHost);
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // TCP connection check — when configured as TCP, or for TCP/UDP service types without explicit HTTP method
  if (healthCheckMethod === 'TCP') {
    const result = await checkTcpConnection(targetHost, targetPort || 80) as { online: boolean; responseTime: number | null };
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // For TCP/UDP service types with no HTTP method configured, default to TCP check
  if ((service.type === 'TCP' || service.type === 'UDP') && (healthCheckMethod !== 'HEAD' && healthCheckMethod !== 'GET')) {
    const result = await checkTcpConnection(targetHost, targetPort || 80) as { online: boolean; responseTime: number | null };
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // HTTP HEAD or GET check
  const baseUrl = backends.length > 0 ? backends[0].url : `${protocol}://${targetHost}:${targetPort}`;
  const fullUrl = baseUrl.includes('://') ? baseUrl : `http://${baseUrl}`;
  const url = `${fullUrl}${healthEndpoint || '/'}`;
  const method = healthCheckMethod === 'HEAD' ? 'HEAD' : 'GET';

  try {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, { method, signal: controller.signal, redirect: method === 'HEAD' ? 'manual' : 'follow' });
    clearTimeout(timeout);
    const responseTime = Date.now() - start;
    const online = response.status >= 200 && response.status < 400;
    return { status: online ? 'ONLINE' : 'OFFLINE', responseTime };
  } catch {
    return { status: 'OFFLINE', responseTime: null };
  }
}

const router = Router();

// Check service health
router.post('/:id/health', requirePermission('services:write'), async (req, res) => {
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
router.post('/health/all', requirePermission('services:write'), async (req, res) => {
  try {
    const services = await prisma.service.findMany({ include: { backends: true } });

    // Run checks in parallel for better performance
    const checks = await Promise.all(
      services.map(async (service) => {
        const { status, responseTime } = await performHealthCheck(service, service.backends);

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
