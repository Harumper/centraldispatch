// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Service × Backend junctions — attach/detach with port/protocol/weight
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { z } from 'zod';
import { autoApplyForService } from './services.js';
import { checkTcpConnection } from './healthCheck.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { AttachBackendSchema } from '../../schemas/backend.js';
import { normalizeBackends, cleanupOrphanEphemeralBackends } from './backendHelpers.js';
import { scopedService } from '../../middleware/scopeGuards.js';
import { scopedBackendAttach } from '../../middleware/scopeBodyGuards.js';
import { scopedJunction } from '../../middleware/backendGrantGuards.js';
import { scopeFor, visibleIds } from '../../utils/scope.js';
import { clientViews } from '../../eeRegistry.js';
import { creatorGrant } from '../../utils/backendGrants.js';
import { normalizeSkipVerify } from '../../services/traefik/dispatcherTls/consistencyGuards.js';
import { probeServiceJunctions, probeServiceInBackground } from '../../services/backendProbe/junctionProbe.js';
import { serviceStrictVerification } from '../../services/backendProbe/strictVerify.js';

const UpdateJunctionSchema = z.object({
  port: z.number().int().min(1).max(65535).optional(),
  protocol: z.enum(['http', 'https', 'h2c', 'tcp', 'udp']).optional(),
  weight: z.number().int().min(1).max(100).optional(),
}).strict();

const router = Router();

// Attach a Backend to a Service on a given port. Accepts either an existing
// backendId or a direct host (Quick IP — upserts a Backend behind the scenes).
router.post('/:id/backends', scopedService, requirePermission('services:write'), validateBody(AttachBackendSchema), scopedBackendAttach, async (req, res) => {
  try {
    const { id } = req.params;
    const service = await prisma.service.findUnique({ where: { id } });
    if (!service) return res.status(404).json({ error: 'Service not found' });
    if (!service.loadBalancer) {
      return res.status(400).json({ error: 'Service must have load balancer enabled to add backends' });
    }

    const [normalized] = await normalizeBackends([req.body], { onCreated: creatorGrant(await scopeFor(req)) });
    if (!normalized) return res.status(400).json({ error: 'Invalid backend payload' });

    // Brique 3: a new https junction joins the service's strict verification (one transport per service)
    const strict = normalized.protocol.toLowerCase() === 'https' ? await serviceStrictVerification(id) : null;
    try {
      const junction = await prisma.serviceBackend.create({
        data: {
          serviceId: id,
          backendId: normalized.backendId,
          port: normalized.port,
          protocol: normalized.protocol,
          weight: normalized.weight,
          ...(strict ?? {}),
        },
        include: { backend: true }
      });

      autoApplyForService(id).catch((err) => console.error('[Backend Add] Auto-apply failed:', err));
      probeServiceInBackground(id); // Track 2 brique 2
      res.status(201).json(junction);
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        return res.status(409).json({ error: 'This backend is already attached to this service on this port' });
      }
      throw error;
    }
  } catch (error) {
    console.error('Error adding backend junction:', error);
    res.status(500).json({ error: 'Failed to add backend' });
  }
});

// Update a junction (port / protocol / weight)
router.put('/:id/backends/:junctionId', scopedService, requirePermission('services:write'), validateBody(UpdateJunctionSchema), scopedJunction, async (req, res) => {
  try {
    const { id, junctionId } = req.params;
    const { port, protocol, weight } = req.body as {
      port?: number; protocol?: string; weight?: number;
    };

    const existing = await prisma.serviceBackend.findUnique({
      where: { id: junctionId },
      select: { serviceId: true }
    });
    if (!existing || existing.serviceId !== id) {
      return res.status(404).json({ error: 'Backend junction not found for this service' });
    }

    // Brique 3: turned https → joins the service's strict verification; turned non-https → it no longer applies (cleared)
    const strict = protocol === undefined ? {} : protocol.toLowerCase() === 'https' ? (await serviceStrictVerification(id)) ?? {} : { verifyServerName: null, verifyAnchorId: null, verifyByAgent: false };
    const junction = await prisma.serviceBackend.update({
      where: { id: junctionId },
      data: { port, protocol, weight, ...strict },
      include: { backend: true }
    });
    await normalizeSkipVerify(id); // Track 1 lot 2-bis: the last https junction may have gone
    probeServiceInBackground(id); // Track 2 brique 2: port / protocol changed — re-measure

    autoApplyForService(id).catch((err) => console.error('[Backend Update] Auto-apply failed:', err));
    res.json(junction);
  } catch (error) {
    console.error('Error updating backend junction:', error);
    res.status(500).json({ error: 'Failed to update backend' });
  }
});

// Detach a backend from a service (min 1 junction must remain)
router.delete('/:id/backends/:junctionId', scopedService, scopedJunction, requirePermission('services:delete'), async (req, res) => {
  try {
    const { id, junctionId } = req.params;

    const existing = await prisma.serviceBackend.findUnique({
      where: { id: junctionId },
      select: { serviceId: true }
    });
    if (!existing || existing.serviceId !== id) {
      return res.status(404).json({ error: 'Backend junction not found for this service' });
    }

    try {
      await prisma.$transaction(async (tx) => {
        const count = await tx.serviceBackend.count({ where: { serviceId: id } });
        if (count <= 1) {
          throw new Error('MINIMUM_BACKENDS');
        }
        return tx.serviceBackend.delete({ where: { id: junctionId } });
      });
    } catch (txError) {
      if ((txError as Error).message === 'MINIMUM_BACKENDS') {
        return res.status(400).json({ error: 'Cannot detach the last backend. Disable load balancer first.' });
      }
      throw txError;
    }

    await normalizeSkipVerify(id); // Track 1 lot 2-bis: the last https junction may have gone
    cleanupOrphanEphemeralBackends().catch((err) => console.error('[Backend Delete] Cleanup failed:', err));
    autoApplyForService(id).catch((err) => console.error('[Backend Delete] Auto-apply failed:', err));
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting backend junction:', error);
    res.status(500).json({ error: 'Failed to delete backend' });
  }
});

// Track 2 brique 2 — re-probe the TLS of every junction now (forced, bounded) and return the measured junctions.
router.post('/:id/tls-probe', scopedService, requirePermission('services:write'), async (req, res) => {
  try {
    const { id } = req.params;
    if (!(await prisma.service.findUnique({ where: { id }, select: { id: true } }))) return res.status(404).json({ error: 'Service not found' });
    const startedAt = new Date();
    const probed = await probeServiceJunctions(id, { force: true });
    const junctions = await prisma.serviceBackend.findMany({ where: { serviceId: id }, include: { backend: true } });
    const scope = await scopeFor(req);
    if (!scope) return res.json({ probed, junctions });
    // a scoped account gets only the junctions of the backends it sees (as GET shows the service) — the count too: the
    // probe itself is unchanged, its result is read back (attempted now = probed now), never another perimeter's backend
    const visible = await visibleIds(req, scope, 'backend');
    const shown = junctions.filter((j) => visible.has(j.backendId));
    res.json({ probed: shown.filter((j) => j.tlsProbeAttemptAt && j.tlsProbeAttemptAt >= startedAt).length, junctions: clientViews().redactDeep(shown) });
  } catch (error) {
    console.error('Error probing backend TLS:', error);
    res.status(500).json({ error: 'Failed to probe backend TLS' });
  }
});

// Check port-level health of all junctions for a service
router.post('/:id/backends/health', scopedService, requirePermission('services:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const service = await prisma.service.findUnique({
      where: { id },
      include: { backends: { include: { backend: true } } }
    });
    if (!service) return res.status(404).json({ error: 'Service not found' });
    if (!service.loadBalancer || service.backends.length === 0) {
      return res.json({ message: 'No backends to check', backends: [] });
    }

    const results = await Promise.all(
      service.backends.map(async (junction) => {
        try {
          const { online, responseTime } = await checkTcpConnection(
            junction.backend.host,
            junction.port
          ) as { online: boolean; responseTime: number };

          await prisma.serviceBackend.update({
            where: { id: junction.id },
            data: {
              healthy: online,
              lastHealthCheck: new Date(),
              healthError: online ? null : 'Connection failed'
            }
          });

          return {
            id: junction.id,
            backend: junction.backend.name,
            host: junction.backend.host,
            port: junction.port,
            healthy: online,
            responseTime,
            checkedAt: new Date()
          };
        } catch (e) {
          await prisma.serviceBackend.update({
            where: { id: junction.id },
            data: {
              healthy: false,
              lastHealthCheck: new Date(),
              healthError: (e as Error).message
            }
          });
          return {
            id: junction.id,
            backend: junction.backend.name,
            host: junction.backend.host,
            port: junction.port,
            healthy: false,
            error: (e as Error).message,
            checkedAt: new Date()
          };
        }
      })
    );

    // a scoped account is told about the backends it sees only (the check itself ran on every junction, unchanged)
    const scope = await scopeFor(req);
    const visible = scope ? await visibleIds(req, scope, 'backend') : null;
    const byJunction = new Map(service.backends.map((j) => [j.id, j.backendId]));
    res.json({ backends: visible ? results.filter((r) => visible.has(byJunction.get(r.id) ?? '')) : results });
  } catch (error) {
    console.error('Error checking backends health:', error);
    res.status(500).json({ error: 'Failed to check backends health' });
  }
});

export default router;
