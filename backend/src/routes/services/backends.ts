import { Router } from 'express';
import prisma from '../../config/database.js';
import { autoApplyForService } from './services.js';
import { checkTcpConnection } from './healthCheck.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

// ===========================================
// Service Backend Management (for Load Balancing)
// ===========================================

// Add backend to service
router.post('/:id/backends', requirePermission('services:write'), async (req, res) => {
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
router.put('/:id/backends/:backendId', requirePermission('services:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const { backendId } = req.params;
    const { url, weight } = req.body;

    // Verify backend belongs to this service
    const existing = await prisma.serviceBackend.findUnique({
      where: { id: backendId },
      select: { serviceId: true }
    });
    if (!existing || existing.serviceId !== id) {
      return res.status(404).json({ error: 'Backend not found for this service' });
    }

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
router.delete('/:id/backends/:backendId', requirePermission('services:delete'), async (req, res) => {
  try {
    const { id, backendId } = req.params;

    // Verify backend belongs to this service
    const existing = await prisma.serviceBackend.findUnique({
      where: { id: backendId },
      select: { serviceId: true }
    });
    if (!existing || existing.serviceId !== id) {
      return res.status(404).json({ error: 'Backend not found for this service' });
    }

    // Atomic check-and-delete to prevent race condition below minimum
    try {
      await prisma.$transaction(async (tx) => {
        const count = await tx.serviceBackend.count({ where: { serviceId: id } });
        if (count <= 1) {
          throw new Error('MINIMUM_BACKENDS');
        }
        return tx.serviceBackend.delete({ where: { id: backendId } });
      });
    } catch (txError) {
      if ((txError as Error).message === 'MINIMUM_BACKENDS') {
        return res.status(400).json({ error: 'Cannot delete the last backend. Disable load balancer first.' });
      }
      throw txError;
    }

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
router.post('/:id/backends/health', requirePermission('services:write'), async (req, res) => {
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

          const { online, responseTime } = await checkTcpConnection(host, port) as { online: boolean; responseTime: number };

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
              healthError: (e as Error).message
            }
          });

          return {
            id: backend.id,
            url: backend.url,
            healthy: false,
            error: (e as Error).message,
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
