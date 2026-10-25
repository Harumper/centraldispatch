// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { autoRedeployWafIfNeeded } from './routeHelpers.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { BulkCreateRoutesSchema } from '../../schemas/misc.js';
import { cleanupOrphanEphemeralBackends } from '../services/backendHelpers.js';
import { scopedRoute } from '../../middleware/scopeGuards.js';
import { scopedRouteBulk } from '../../middleware/scopeBodyGuards.js';
import { scopeFor } from '../../utils/scope.js';
import { backendsExclusiveTo, purgeDetachedBackends } from '../../utils/scopeCascade.js';

const router = Router();

// Toggle route enabled/disabled
router.patch('/:id/toggle', scopedRoute, requirePermission('routes:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const current = await prisma.route.findUnique({
      where: { id },
      include: { domain: { select: { traefikId: true } } }
    });
    if (!current) {
      return res.status(404).json({ error: 'Route not found' });
    }

    const route = await prisma.route.update({
      where: { id },
      data: { enabled: !current.enabled }
    });

    // Auto-apply config if route's domain is assigned to a Traefik instance
    if (current.domain?.traefikId) {
      traefikService.autoApplyConfig(current.domain.traefikId).catch(err => {
        console.error('[Route Toggle] Auto-apply failed:', err);
      });

      // Auto-redeploy WAF if enabled (async, don't block response)
      autoRedeployWafIfNeeded(current.domain.traefikId);
    }

    res.json(route);
  } catch (error) {
    console.error('Error toggling route:', error);
    res.status(500).json({ error: 'Failed to toggle route' });
  }
});

// Delete route
router.delete('/:id', scopedRoute, requirePermission('routes:delete'), async (req, res) => {
  try {
    const { id } = req.params;

    const route = await prisma.route.findUnique({
      where: { id },
      include: { domain: { select: { traefikId: true } } }
    });
    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    const traefikIdToUpdate = route.domain?.traefikId;
    const orphanServiceId = route.serviceId;
    // Scoped delete: backends exclusive to the service this route may orphan go with it (scopeCascade).
    const scope = await scopeFor(req);
    const exclusiveBackends = orphanServiceId && scope ? await backendsExclusiveTo([orphanServiceId], scope.grantee) : [];

    await prisma.route.delete({ where: { id } });

    // Clean up orphaned service if no other routes use it
    if (orphanServiceId) {
      const otherRoutes = await prisma.route.count({
        where: { serviceId: orphanServiceId }
      });
      if (otherRoutes === 0) {
        await prisma.service.delete({ where: { id: orphanServiceId } }).catch(err => {
          console.warn('[Route Delete] Failed to clean up orphaned service:', (err as Error).message);
        });
        // Cascade dropped its junctions — sweep any ephemeral backend left orphaned.
        await cleanupOrphanEphemeralBackends().catch(err =>
          console.warn('[Route Delete] Ephemeral cleanup failed:', (err as Error).message));
        await purgeDetachedBackends(exclusiveBackends);
        console.log(`[Route Delete] Cleaned up orphaned service ${orphanServiceId}`);
      }
    }

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.ROUTE,
      resourceType: 'Route',
      resourceId: id,
      resourceName: route.name,
      previousState: route,
      userId: req.session?.user?.id
    });

    // Auto-apply config if route's domain was assigned to a Traefik instance
    if (traefikIdToUpdate) {
      traefikService.autoApplyConfig(traefikIdToUpdate).catch(err => {
        console.error('[Route Delete] Auto-apply failed:', err);
      });

      // Auto-redeploy WAF if enabled (async, don't block response)
      autoRedeployWafIfNeeded(traefikIdToUpdate);
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting route:', error);
    res.status(500).json({ error: 'Failed to delete route' });
  }
});

// Bulk create routes for a domain
router.post('/bulk', requirePermission('routes:write'), validateBody(BulkCreateRoutesSchema), scopedRouteBulk, async (req, res) => {
  try {
    const { domainId, routes } = req.body;

    if (!domainId || !routes || !Array.isArray(routes)) {
      return res.status(400).json({ error: 'Invalid request' });
    }

    // Get domain to find associated Traefik instance
    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      select: { traefikId: true }
    });

    const created = await prisma.route.createMany({
      data: routes.map(r => ({
        name: r.name || `route-${Date.now()}`,
        domainId,
        type: r.type || 'HTTP',
        subdomain: r.subdomain || '@',
        pathPrefix: r.pathPrefix,
        serviceUrl: r.serviceUrl,
        serviceName: r.serviceName,
        middlewares: r.middlewares || [],
        tlsEnabled: r.tlsEnabled !== false,
        certResolver: r.certResolver || 'letsencrypt',
        priority: r.priority || 0,
        enabled: r.enabled !== false
      }))
    });

    // Auto-apply config if domain is assigned to a Traefik instance
    if (domain?.traefikId) {
      traefikService.autoApplyConfig(domain.traefikId).catch(err => {
        console.error('[Route Bulk Create] Auto-apply failed:', err);
      });

      // Auto-redeploy WAF if enabled (async, don't block response)
      autoRedeployWafIfNeeded(domain.traefikId);
    }

    res.status(201).json({ count: created.count });
  } catch (error) {
    console.error('Error bulk creating routes:', error);
    res.status(500).json({ error: 'Failed to create routes' });
  }
});

export default router;
