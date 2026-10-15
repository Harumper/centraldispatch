// SPDX-License-Identifier: AGPL-3.0-or-later
/** Extracted from crud.ts (300-line rule) — unchanged: the one-shot migration of routes without a service. */
import { Router } from 'express';
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { normalizeBackends } from './backendHelpers.js';

const router = Router();

// Migrate orphaned routes: create a Service for each route without serviceId
router.post('/migrate-orphans', requirePermission('services:write'), async (req, res) => {
  try {
    const orphanRoutes = await prisma.route.findMany({
      where: { serviceId: null },
      include: { domain: { select: { name: true, traefikId: true } } }
    });

    if (orphanRoutes.length === 0) {
      return res.json({ migrated: 0, message: 'No orphaned routes found' });
    }

    const results = [];
    for (const route of orphanRoutes) {
      const normalized = await normalizeBackends([{ url: route.serviceUrl }]);
      const service = await prisma.service.create({
        data: {
          name: route.serviceName || route.name,
          type: route.type,
          backends: normalized.length > 0 ? {
            create: normalized.map((b) => ({
              backendId: b.backendId,
              port: b.port,
              protocol: b.protocol,
              weight: b.weight
            }))
          } : undefined
        }
      });

      await prisma.route.update({
        where: { id: route.id },
        data: { serviceId: service.id }
      });

      results.push({
        routeId: route.id,
        routeName: route.name,
        serviceId: service.id,
        serviceName: service.name,
        backendUrl: route.serviceUrl
      });

      console.log(`[Migration] Created service "${service.name}" for orphan route "${route.name}"`);
    }

    // Auto-apply configs for affected instances
    const traefikIds = [...new Set(
      orphanRoutes
        .filter(r => r.domain?.traefikId)
        .map(r => r.domain!.traefikId!)
    )];
    for (const traefikId of traefikIds) {
      traefikService.autoApplyConfig(traefikId).catch(err => {
        console.error('[Migration] Auto-apply failed:', err);
      });
    }

    res.json({ migrated: results.length, results });
  } catch (error) {
    console.error('Error migrating orphan routes:', error);
    res.status(500).json({ error: 'Failed to migrate orphan routes' });
  }
});

export default router;
