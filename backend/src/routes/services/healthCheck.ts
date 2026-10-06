// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import net from 'net';
import { execFile } from 'child_process';
import { buildSsrfBlocklist, resolveGuardedIp as guardIp } from '../../services/ssrfGuard.js';
import { ServiceStatus, Service, Prisma } from '@prisma/client';

type JunctionWithBackend = Prisma.ServiceBackendGetPayload<{ include: { backend: true } }>;

function junctionUrl(j: JunctionWithBackend): string {
  return `${j.protocol}://${j.backend.host}:${j.port}`;
}
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { operableService } from '../../middleware/scopeGuards.js';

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

const VALID_HOST_REGEX = /^[a-zA-Z0-9.-]+$/;

/**
 * SSRF denylist for health-check targets, evaluated on the RESOLVED IP (not the
 * hostname — a name-based blocklist is bypassable via DNS or redirects).
 *
 * Design decision (mono-tenant reverse-proxy): RFC1918 private ranges are
 * ALLOWED by default because pointing at internal backends is the product's
 * core use case — blocking them would break normal operation. We block only
 * what a legitimate backend never is: loopback, link-local (which is where
 * 169.254.169.254 cloud metadata lives), known cloud-metadata IPs, and the
 * unspecified address. Operators who run only public backends can set
 * HEALTHCHECK_BLOCK_PRIVATE_IPS=true to also deny private/ULA ranges.
 */
const BLOCK_PRIVATE_IPS = process.env.HEALTHCHECK_BLOCK_PRIVATE_IPS === 'true';

const SSRF_BLOCKLIST = buildSsrfBlocklist({ blockPrivate: BLOCK_PRIVATE_IPS });

/** See services/ssrfGuard.ts — same resolve-then-pin contract as before the extraction. */
async function resolveGuardedIp(host: string): Promise<string | null> {
  return guardIp(host, SSRF_BLOCKLIST, 'HealthCheck');
}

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
  preloadedBackends?: JunctionWithBackend[]
): Promise<{ status: string; responseTime: number | null }> {
  const { healthEndpoint, healthCheckMethod } = service;

  if (healthCheckMethod === 'NONE') {
    return { status: 'UNKNOWN', responseTime: null };
  }

  // Services always reference backends through the junction; pull the first one.
  const backends = preloadedBackends ?? await prisma.serviceBackend.findMany({
    where: { serviceId: service.id },
    include: { backend: true }
  });

  if (backends.length === 0) return { status: 'UNKNOWN', responseTime: null };
  const targetHost = backends[0].backend.host;
  const targetPort = backends[0].port;

  // SSRF protection: resolve the target and refuse loopback / link-local /
  // cloud-metadata / unspecified IPs. Blocking on the resolved IP (not the
  // hostname) defeats DNS/redirect bypasses. Private ranges stay allowed by
  // default — see SSRF_BLOCKLIST for the rationale and the opt-in override.
  const targetIp = await resolveGuardedIp(targetHost);
  if (!targetIp) {
    return { status: 'UNKNOWN', responseTime: null };
  }

  // ICMP ping — only if explicitly configured. Ping the validated IP.
  if (healthCheckMethod === 'ICMP') {
    const result = await checkIcmpPing(targetIp);
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // TCP connection check — when configured as TCP, or for TCP/UDP service types
  // without explicit HTTP method. Connect to the validated IP (pinned).
  if (healthCheckMethod === 'TCP') {
    const result = await checkTcpConnection(targetIp, targetPort || 80) as { online: boolean; responseTime: number | null };
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // For TCP/UDP service types with no HTTP method configured, default to TCP check
  if ((service.type === 'TCP' || service.type === 'UDP') && (healthCheckMethod !== 'HEAD' && healthCheckMethod !== 'GET')) {
    const result = await checkTcpConnection(targetIp, targetPort || 80) as { online: boolean; responseTime: number | null };
    return { status: result.online ? 'ONLINE' : 'OFFLINE', responseTime: result.responseTime };
  }

  // HTTP HEAD or GET check. Keep the hostname in the URL (Host header / TLS SNI
  // correctness); the resolved IP was already validated above. redirect:'manual'
  // so a 3xx is treated as a result, never followed to an internal target.
  const baseUrl = junctionUrl(backends[0]);
  const url = `${baseUrl}${healthEndpoint || '/'}`;
  const method = healthCheckMethod === 'HEAD' ? 'HEAD' : 'GET';

  try {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(url, { method, signal: controller.signal, redirect: 'manual' });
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
router.post('/:id/health', operableService, requirePermission('services:write'), async (req, res) => {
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
    const services = await prisma.service.findMany({ include: { backends: { include: { backend: true } } } });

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
