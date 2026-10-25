// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateServiceSchema, UpdateServiceSchema } from '../../schemas/service.js';
import { normalizeBackends, cleanupOrphanEphemeralBackends } from './backendHelpers.js';
import { scopeFor } from '../../utils/scope.js';
import { creatorGrant } from '../../utils/backendGrants.js';
import { scopedService } from '../../middleware/scopeGuards.js';
import { scopedServiceBackends, preservedJunctionIds } from '../../middleware/scopeBodyGuards.js';
import { clientViews } from '../../eeRegistry.js';
import { skipVerifyDecision } from '../../services/traefik/dispatcherTls/consistencyGuards.js';
import { probeServiceInBackground } from '../../services/backendProbe/junctionProbe.js';

/**
 * Auto-apply Traefik config for all instances using this service.
 * Finds all routes linked to the service, then their domains, then their Traefik instances.
 */
export async function autoApplyForService(serviceId: string): Promise<number> {
  try {
    const routes = await prisma.route.findMany({ where: { serviceId }, include: { domain: { select: { traefikId: true } } } });
    const traefikIds = [...new Set(
      routes
        .filter((r): r is typeof r & { domain: { traefikId: string } } => !!r.domain?.traefikId)
        .map(r => r.domain.traefikId)
    )];

    for (const traefikId of traefikIds) {
      console.log(`[Service Update] Auto-applying config for Traefik instance ${traefikId}`);
      await traefikService.autoApplyConfig(traefikId);
    }

    return traefikIds.length;
  } catch (err) {
    console.error('[Service Update] Auto-apply failed:', (err as Error).message);
    return 0;
  }
}

const router = Router();

// Create service
router.post('/', requirePermission('services:write'), validateBody(CreateServiceSchema), scopedServiceBackends, async (req, res) => {
  try {
    const {
      name,
      description,
      type,
      healthEndpoint,
      healthCheckMethod,
      healthCheckInterval,
      tags,
      environment,
      positionX,
      positionY,
      // Load balancer settings (loadBalancer is a UI flag only)
      loadBalancer,
      lbStrategy,
      lbStickySessions,
      lbCookieName,
      lbHealthCheck,
      lbHealthPath,
      lbHealthInterval,
      lbHealthTimeout,
      lbPassHostHeader,
      insecureSkipVerify,
      backends
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'name is required' });
    }

    if (!backends || !Array.isArray(backends) || backends.length === 0) {
      return res.status(400).json({ error: 'At least one backend is required' });
    }

    const normalizedBackends = await normalizeBackends(backends, { onCreated: creatorGrant(await scopeFor(req)) });
    if (normalizedBackends.length === 0) {
      return res.status(400).json({ error: 'No valid backend provided' });
    }
    const skipVerify = skipVerifyDecision({ requested: insecureSkipVerify, stored: false, protocols: normalizedBackends.map((b) => b.protocol) }); // Track 1 lot 2-bis
    if (!skipVerify.ok) { await cleanupOrphanEphemeralBackends(); return res.status(400).json({ error: skipVerify.error }); }

    const service = await prisma.service.create({
      data: {
        name,
        description,
        type: type || 'HTTP',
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
        insecureSkipVerify: skipVerify.value,
        createdById: (await scopeFor(req))?.ownerId ?? null, // scoped creator: owns it until a route attaches it
        backends: {
          create: normalizedBackends.map((b) => ({
            backendId: b.backendId,
            port: b.port,
            protocol: b.protocol,
            weight: b.weight
          }))
        }
      },
      include: {
        backends: { include: { backend: true } }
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

    probeServiceInBackground(service.id); // Track 2 brique 2: measure what the backends present (async)
    const viewer = await scopeFor(req);
    res.status(201).json(viewer ? (await clientViews().clientServices(req, viewer, [service]))[0] : service); // as GET shows it
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return res.status(400).json({ error: 'Service with this host:port already exists' });
    }
    console.error('Error creating service:', error);
    res.status(500).json({ error: 'Failed to create service' });
  }
});

// Update service
router.put('/:id', scopedService, requirePermission('services:write'), validateBody(UpdateServiceSchema), scopedServiceBackends, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.service.findUnique({
      where: { id },
      include: { backends: { include: { backend: true } } }
    });

    if (!previous) return res.status(404).json({ error: 'Service not found' });
    const scope = await scopeFor(req);
    // P1 v2: a scoped operator's list never touches the junctions it cannot detach (LOCKED / not granted): kept as they are
    const preserved = previous.backends.filter((j) => preservedJunctionIds(req).includes(j.id));
    const normalizedBackends = updates.backends !== undefined
      ? (await normalizeBackends(updates.backends, { onCreated: creatorGrant(scope) })).filter((b) => !preserved.some((p) => p.backendId === b.backendId && p.port === b.port))
      : null;
    const protocols = (normalizedBackends ? [...normalizedBackends, ...preserved] : previous.backends).map((b) => b.protocol);
    const skipVerify = skipVerifyDecision({ requested: updates.insecureSkipVerify, stored: previous.insecureSkipVerify, protocols }); // Track 1 lot 2-bis
    if (!skipVerify.ok) { await cleanupOrphanEphemeralBackends(); return res.status(400).json({ error: skipVerify.error }); }

    // Brique 3: the service's strict verification survives the junction replacement (else a save would silently
    // fall back to public-roots verification — a broken route for an IP / private-CA backend); new https rows get it too.
    const strict = previous.backends.find((j) => j.protocol.toLowerCase() === 'https' && (j.verifyServerName || j.verifyAnchorId));
    // Handle backends update if provided — atomic delete + create
    if (normalizedBackends) {
      await prisma.$transaction(async (tx) => {
        await tx.serviceBackend.deleteMany({ where: { serviceId: id, id: { notIn: preserved.map((p) => p.id) } } });
        if (normalizedBackends.length > 0) {
          await tx.serviceBackend.createMany({
            data: normalizedBackends.map((b) => ({
              serviceId: id,
              backendId: b.backendId,
              port: b.port,
              protocol: b.protocol,
              weight: b.weight,
              ...(strict && b.protocol.toLowerCase() === 'https' ? { verifyServerName: strict.verifyServerName, verifyAnchorId: strict.verifyAnchorId, verifyByAgent: strict.verifyByAgent } : {}),
            }))
          });
        }
      });
      // Backends were replaced — drop any ephemeral backend left orphaned.
      await cleanupOrphanEphemeralBackends();
    }

    const service = await prisma.service.update({
      where: { id },
      data: {
        name: updates.name,
        description: updates.description,
        type: updates.type,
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
        lbPassHostHeader: updates.lbPassHostHeader,
        insecureSkipVerify: skipVerify.value,
      },
      include: {
        backends: { include: { backend: true } }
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

    probeServiceInBackground(id); // Track 2 brique 2: re-measure after a save (async, debounced)
    // a scoped account sees the service as GET shows it: never a backend outside its perimeter (no oracle)
    res.json(scope ? (await clientViews().clientServices(req, scope, [service]))[0] : service);
  } catch (error) {
    console.error('Error updating service:', error);
    res.status(500).json({ error: 'Failed to update service' });
  }
});

export default router;
