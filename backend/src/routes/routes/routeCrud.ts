import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import wafService from '../../services/wafService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateRouteSchema, UpdateRouteSchema } from '../../schemas/route.js';

const router = Router();

/**
 * Validate and normalize service URL based on route type
 */
export function validateServiceUrl(serviceUrl: string, routeType: string) {
  if (!serviceUrl) return serviceUrl;

  if (routeType === 'HTTP') {
    if (serviceUrl.startsWith('tcp://') || serviceUrl.startsWith('udp://')) {
      return serviceUrl.replace(/^tcp:\/\//, 'http://').replace(/^udp:\/\//, 'http://');
    } else if (!serviceUrl.startsWith('http://') && !serviceUrl.startsWith('https://')) {
      return `http://${serviceUrl}`;
    }
  } else if (routeType === 'TCP') {
    if (serviceUrl.startsWith('http://') || serviceUrl.startsWith('https://')) {
      return serviceUrl.replace(/^https?:\/\//, 'tcp://');
    } else if (!serviceUrl.startsWith('tcp://')) {
      return `tcp://${serviceUrl}`;
    }
  } else if (routeType === 'UDP') {
    if (!serviceUrl.startsWith('udp://')) {
      return `udp://${serviceUrl.replace(/^.*:\/\//, '')}`;
    }
  }

  return serviceUrl;
}

/**
 * Auto-redeploy WAF container when routes change
 * This triggers a container restart with updated settings
 */
export async function autoRedeployWafIfNeeded(traefikId: string) {
  if (!traefikId) return;

  try {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: traefikId },
      select: { wafEnabled: true, wafContainerName: true, name: true }
    });

    // Only redeploy if WAF is enabled and container exists
    if (dispatcher?.wafEnabled && dispatcher?.wafContainerName) {
      console.log(`[Route Change] Auto-redeploying WAF for dispatcher ${dispatcher.name}`);
      await wafService.redeploy(traefikId);
    }
  } catch (err) {
    console.error('[Route Change] Auto-redeploy WAF failed:', (err as Error).message);
  }
}

// Get all routes
router.get('/', async (req, res) => {
  try {
    const { domainId, enabled } = req.query;

    const where: Prisma.RouteWhereInput = {};
    if (domainId) where.domainId = String(domainId);
    if (enabled !== undefined) where.enabled = enabled === 'true';

    const routes = await prisma.route.findMany({
      where,
      include: {
        domain: {
          select: { id: true, name: true }
        },
        service: {
          include: { backends: { include: { backend: true } } }
        }
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }]
    });

    res.json(routes);
  } catch (error) {
    console.error('Error fetching routes:', error);
    res.status(500).json({ error: 'Failed to fetch routes' });
  }
});

// Get route by ID
router.get('/:id', async (req, res) => {
  try {
    const route = await prisma.route.findUnique({
      where: { id: req.params.id },
      include: {
        domain: true
      }
    });

    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    res.json(route);
  } catch (error) {
    console.error('Error fetching route:', error);
    res.status(500).json({ error: 'Failed to fetch route' });
  }
});

// Create route
router.post('/', requirePermission('routes:write'), validateBody(CreateRouteSchema), async (req, res) => {
  try {
    const {
      name,
      domainId,
      serviceId,
      type,
      subdomain,
      pathPrefix,
      serviceUrl,
      serviceName,
      middlewares,
      tlsEnabled,
      certResolver,
      priority,
      enabled
    } = req.body;

    // Validate required fields
    if (!domainId || !serviceUrl) {
      return res.status(400).json({
        error: 'domainId and serviceUrl are required'
      });
    }

    const routeType = type || 'HTTP';
    const validatedServiceUrl = validateServiceUrl(serviceUrl, routeType);

    // Auto-create a Service if none is linked
    let resolvedServiceId = serviceId || null;
    if (!resolvedServiceId) {
      const routeName = name || `route-${Date.now()}`;
      const { normalizeBackends } = await import('../services/backendHelpers.js');
      const normalized = await normalizeBackends([{ url: validatedServiceUrl }]);
      const autoService = await prisma.service.create({
        data: {
          name: serviceName || routeName,
          protocol: routeType === 'HTTP' ? 'http' : routeType.toLowerCase(),
          type: routeType,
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
      resolvedServiceId = autoService.id;
      console.log(`[Route Create] Auto-created service "${autoService.name}" for route`);
    }

    const route = await prisma.route.create({
      data: {
        name: name || `route-${Date.now()}`,
        domainId,
        serviceId: resolvedServiceId,
        type: routeType,
        subdomain: subdomain || '@',
        pathPrefix,
        serviceUrl: validatedServiceUrl,
        serviceName,
        middlewares: middlewares || [],
        tlsEnabled: tlsEnabled !== false,
        certResolver: certResolver || 'letsencrypt',
        priority: priority || 0,
        enabled: enabled !== false
      },
      include: {
        domain: { select: { id: true, name: true, traefikId: true } }
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.ROUTE,
      resourceType: 'Route',
      resourceId: route.id,
      resourceName: route.name,
      newState: route,
      userId: req.session?.user?.id
    });

    // Auto-apply config if route's domain is assigned to a Traefik instance
    if (route.domain?.traefikId) {
      traefikService.autoApplyConfig(route.domain.traefikId).catch(err => {
        console.error('[Route Create] Auto-apply failed:', err);
      });

      // Auto-redeploy WAF if enabled (async, don't block response)
      autoRedeployWafIfNeeded(route.domain.traefikId);
    }

    res.status(201).json(route);
  } catch (error) {
    console.error('Error creating route:', error);
    res.status(500).json({ error: 'Failed to create route' });
  }
});

// Update route
router.put('/:id', requirePermission('routes:write'), validateBody(UpdateRouteSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.route.findUnique({
      where: { id },
      include: { domain: { select: { id: true, traefikId: true } } }
    });

    const routeType = updates.type || previous?.type || 'HTTP';
    const validatedServiceUrl = updates.serviceUrl
      ? validateServiceUrl(updates.serviceUrl, routeType)
      : updates.serviceUrl;

    const route = await prisma.route.update({
      where: { id },
      data: {
        name: updates.name,
        domainId: updates.domainId,
        serviceId: updates.serviceId,
        type: updates.type,
        subdomain: updates.subdomain,
        pathPrefix: updates.pathPrefix,
        serviceUrl: validatedServiceUrl,
        serviceName: updates.serviceName,
        middlewares: updates.middlewares,
        tlsEnabled: updates.tlsEnabled,
        certResolver: updates.certResolver,
        priority: updates.priority,
        enabled: updates.enabled,
        websocket: updates.websocket,
        stripPrefix: updates.stripPrefix,
        passHostHeader: updates.passHostHeader,
        // WAF settings
        wafEnabled: updates.wafEnabled,
        wafMode: updates.wafMode,
        wafLevel: updates.wafLevel,
        wafCustomRules: updates.wafCustomRules,
        // Timeouts
        responseTimeout: updates.responseTimeout,
        idleTimeout: updates.idleTimeout
      },
      include: {
        domain: { select: { id: true, name: true, traefikId: true } }
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.ROUTE,
      resourceType: 'Route',
      resourceId: route.id,
      resourceName: route.name,
      previousState: previous,
      newState: route,
      userId: req.session?.user?.id
    });

    // Auto-apply config if route's domain is assigned to a Traefik instance
    if (route.domain?.traefikId) {
      traefikService.autoApplyConfig(route.domain.traefikId).catch(err => {
        console.error('[Route Update] Auto-apply failed:', err);
      });

      // Auto-redeploy WAF if enabled (async, don't block response)
      autoRedeployWafIfNeeded(route.domain.traefikId);
    }

    // If the route moved to a different domain, re-apply the previous
    // domain's config too so the route is dropped from its old Traefik.
    const prevTraefikId = previous?.domain?.traefikId;
    if (prevTraefikId && prevTraefikId !== route.domain?.traefikId) {
      traefikService.autoApplyConfig(prevTraefikId).catch(err => {
        console.error('[Route Update] Auto-apply (previous domain) failed:', err);
      });
    }

    res.json(route);
  } catch (error) {
    console.error('Error updating route:', error);
    res.status(500).json({ error: 'Failed to update route' });
  }
});

export default router;
