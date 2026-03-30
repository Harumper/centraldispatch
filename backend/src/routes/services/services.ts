import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';

// Re-export autoApplyForService so existing imports from './services.js' still work
export { autoApplyForService } from './crud.js';

const router = Router();

// Get all services
router.get('/', async (req, res) => {
  try {
    const { status, environment } = req.query;

    const where: Prisma.ServiceWhereInput = {};
    if (status) where.status = String(status) as Prisma.ServiceWhereInput['status'];
    if (environment) where.environment = String(environment);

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

    // Collect affected Traefik instances before deleting
    const affectedRoutes = await prisma.route.findMany({
      where: { serviceId: id },
      include: { domain: { select: { traefikId: true } } }
    });
    const traefikIds = [...new Set(
      affectedRoutes
        .filter(r => r.domain?.traefikId)
        .map(r => r.domain!.traefikId!)
    )];

    // Delete all routes linked to this service
    await prisma.route.deleteMany({ where: { serviceId: id } });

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

    // Auto-apply config for affected instances
    for (const traefikId of traefikIds) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Service Delete] Auto-apply failed:', err);
      });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting service:', error);
    res.status(500).json({ error: 'Failed to delete service' });
  }
});

export default router;
