// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

import { cleanupOrphanEphemeralBackends } from './backendHelpers.js';
import { scopeFor, scopeWhere, withScope } from '../../utils/scope.js';
import { clientViews } from '../../eeRegistry.js';
import { scopedService } from '../../middleware/scopeGuards.js';
import { backendsExclusiveTo, purgeDetachedBackends } from '../../utils/scopeCascade.js';
import { backendInclude } from '../../utils/backendAgentInclude.js';

// Re-export autoApplyForService so existing imports from './services.js' still work
export { autoApplyForService } from './crud.js';

const router = Router();

// Get all services
router.get('/', async (req, res) => {
  try {
    const { status, environment } = req.query;

    const where: Prisma.ServiceWhereInput = { archivedAt: null };
    if (status) where.status = String(status) as Prisma.ServiceWhereInput['status'];
    if (environment) where.environment = String(environment);
    const scope = await scopeFor(req);

    const services = await prisma.service.findMany({
      where: withScope(where, scopeWhere.service(scope)),
      include: {
        backends: {
          include: { backend: backendInclude(), verifyAnchor: { select: { id: true, name: true, kind: true } } }, // T5: + cert agent (Pro) ; brique 3: the trust anchor (no PEM)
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

    res.json(scope ? await clientViews().clientServices(req, scope, services) : services);
  } catch (error) {
    console.error('Error fetching services:', error);
    res.status(500).json({ error: 'Failed to fetch services' });
  }
});

// List archived services (must be before /:id to avoid matching "archived" as ID)
router.get('/archived', async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const services = await prisma.service.findMany({
      where: withScope({ archivedAt: { not: null } }, scopeWhere.service(scope)),
      include: { backends: { include: { backend: true } }, _count: { select: { routes: true } } },
      orderBy: { archivedAt: 'desc' }
    });
    res.json(scope ? await clientViews().clientServices(req, scope, services) : services);
  } catch (error) {
    console.error('Error fetching archived services:', error);
    res.status(500).json({ error: 'Failed to fetch archived services' });
  }
});

// Get service by ID
router.get('/:id', async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const service = await prisma.service.findFirst({
      where: withScope({ id: req.params.id }, scopeWhere.service(scope)), // out of scope = not found (no oracle)
      include: {
        backends: {
          include: { backend: true, verifyAnchor: { select: { id: true, name: true, kind: true } } }, // brique 3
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

    res.json(scope ? (await clientViews().clientServices(req, scope, [service]))[0] : service);
  } catch (error) {
    console.error('Error fetching service:', error);
    res.status(500).json({ error: 'Failed to fetch service' });
  }
});

// Update service position
router.patch('/:id/position', scopedService, requirePermission('services:write'), async (req, res) => {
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

// Archive service (soft-delete — purged after 30 days)
router.delete('/:id', scopedService, requirePermission('services:delete'), async (req, res) => {
  try {
    const { id } = req.params;
    const { permanent } = req.query;

    const service = await prisma.service.findUnique({
      where: { id },
      include: { routes: { include: { domain: { select: { traefikId: true } } } } }
    });

    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    const traefikIds = [...new Set(
      service.routes.filter(r => r.domain?.traefikId).map(r => r.domain!.traefikId!)
    )];

    if (permanent === 'true') {
      // Hard-delete: the FK cascades routes and backend junctions (Route.serviceId
      // ON DELETE CASCADE) — no ghost route can survive its service. Scoped: the backends
      // exclusive to it go too, shared ones are only detached (utils/scopeCascade.ts).
      const scope = await scopeFor(req);
      const exclusiveBackends = scope ? await backendsExclusiveTo([id], scope.grantee) : [];
      await prisma.service.delete({ where: { id } });
      await cleanupOrphanEphemeralBackends();
      await purgeDetachedBackends(exclusiveBackends);
    } else {
      // Archive: routes STAY attached (they used to be detached to serviceId=NULL,
      // which made them orphans the generator kept routing to a dead target, and
      // restore could never reattach them). The generator ignores routes of an
      // archived service, so they stop routing now and come back on restore.
      await prisma.service.update({ where: { id }, data: { archivedAt: new Date() } });
    }

    await logAudit({
      action: AuditAction.DELETE,
      category: 'SERVICE',
      resourceType: 'Service',
      resourceId: id,
      resourceName: service.name,
      previousState: service,
      userId: req.session?.user?.id
    });

    for (const traefikId of traefikIds) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Service Delete] Auto-apply failed:', err);
      });
    }

    res.json({ success: true, archived: permanent !== 'true', routes: service.routes.length });
  } catch (error) {
    console.error('Error deleting service:', error);
    res.status(500).json({ error: 'Failed to delete service' });
  }
});

// Restore archived service
router.post('/:id/restore', scopedService, requirePermission('services:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const service = await prisma.service.findUnique({
      where: { id },
      include: { routes: { select: { domain: { select: { traefikId: true } } } } }
    });
    if (!service || !service.archivedAt) {
      return res.status(404).json({ error: 'Archived service not found' });
    }

    await prisma.service.update({ where: { id }, data: { archivedAt: null } });
    console.log(`[Service] Restored archived service "${service.name}"`);

    // Its routes were kept attached and silenced while archived: bring them back.
    const traefikIds = [...new Set(service.routes.map(r => r.domain?.traefikId).filter((t): t is string => !!t))];
    for (const traefikId of traefikIds) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Service Restore] Auto-apply failed:', err);
      });
    }
    const { routes, ...rest } = service;
    res.json({ success: true, service: { ...rest, archivedAt: null }, routes: routes.length });
  } catch (error) {
    console.error('Error restoring service:', error);
    res.status(500).json({ error: 'Failed to restore service' });
  }
});


export default router;
