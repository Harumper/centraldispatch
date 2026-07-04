import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

import { cleanupOrphanEphemeralBackends } from './backendHelpers.js';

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

    const services = await prisma.service.findMany({
      where,
      include: {
        backends: {
          include: { backend: true },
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

// List archived services (must be before /:id to avoid matching "archived" as ID)
router.get('/archived', async (_req, res) => {
  try {
    const services = await prisma.service.findMany({
      where: { archivedAt: { not: null } },
      include: { backends: { include: { backend: true } } },
      orderBy: { archivedAt: 'desc' }
    });
    res.json(services);
  } catch (error) {
    console.error('Error fetching archived services:', error);
    res.status(500).json({ error: 'Failed to fetch archived services' });
  }
});

// Get service by ID
router.get('/:id', async (req, res) => {
  try {
    const service = await prisma.service.findUnique({
      where: { id: req.params.id },
      include: {
        backends: {
          include: { backend: true },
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

// Update service position
router.patch('/:id/position', requirePermission('services:write'), async (req, res) => {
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
router.delete('/:id', requirePermission('services:delete'), async (req, res) => {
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
      // Hard-delete (for purge or manual permanent delete)
      await prisma.$transaction([
        prisma.route.deleteMany({ where: { serviceId: id } }),
        prisma.serviceBackend.deleteMany({ where: { serviceId: id } }),
        prisma.service.delete({ where: { id } })
      ]);
      await cleanupOrphanEphemeralBackends();
    } else {
      // Soft-delete: archive service, detach routes
      await prisma.$transaction([
        prisma.route.updateMany({ where: { serviceId: id }, data: { serviceId: null } }),
        prisma.service.update({ where: { id }, data: { archivedAt: new Date() } })
      ]);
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

    res.json({ success: true, archived: permanent !== 'true' });
  } catch (error) {
    console.error('Error deleting service:', error);
    res.status(500).json({ error: 'Failed to delete service' });
  }
});

// Restore archived service
router.post('/:id/restore', requirePermission('services:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const service = await prisma.service.findUnique({ where: { id } });
    if (!service || !service.archivedAt) {
      return res.status(404).json({ error: 'Archived service not found' });
    }

    await prisma.service.update({ where: { id }, data: { archivedAt: null } });
    console.log(`[Service] Restored archived service "${service.name}"`);
    res.json({ success: true, service: { ...service, archivedAt: null } });
  } catch (error) {
    console.error('Error restoring service:', error);
    res.status(500).json({ error: 'Failed to restore service' });
  }
});


export default router;
