// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateRouteSchema, UpdateRouteSchema } from '../../schemas/route.js';
import { scopeFor, scopeWhere, withScope } from '../../utils/scope.js';
import { clientViews } from '../../eeRegistry.js';
import { scopedRoute } from '../../middleware/scopeGuards.js';
import { scopedRouteCreate, scopedRouteUpdate, newRouteTarget } from '../../middleware/scopeBodyGuards.js';
import { validateServiceUrl, autoRedeployWafIfNeeded, findDuplicateRoute } from './routeHelpers.js';

const router = Router();

// Get all routes
router.get('/', async (req, res) => {
  try {
    const { domainId, enabled } = req.query;

    const where: Prisma.RouteWhereInput = {};
    if (domainId) where.domainId = String(domainId);
    if (enabled !== undefined) where.enabled = enabled === 'true';
    const scope = await scopeFor(req);

    const routes = await prisma.route.findMany({
      where: withScope(where, scopeWhere.route(scope)),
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

    res.json(scope ? await clientViews().clientRoutes(req, scope, routes) : routes);
  } catch (error) {
    console.error('Error fetching routes:', error);
    res.status(500).json({ error: 'Failed to fetch routes' });
  }
});

// Get route by ID
router.get('/:id', async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const route = await prisma.route.findFirst({
      where: withScope({ id: req.params.id }, scopeWhere.route(scope)), // out of scope = not found (no oracle)
      include: {
        domain: true
      }
    });

    if (!route) {
      return res.status(404).json({ error: 'Route not found' });
    }

    res.json(scope ? clientViews().redactDeep(route) : route);
  } catch (error) {
    console.error('Error fetching route:', error);
    res.status(500).json({ error: 'Failed to fetch route' });
  }
});

/** G2 — a scoped operator's NEW route target (scopeBodyGuards allowed it under the flag): an unknown host becomes its backend row. */
async function grantRouteTarget(req: object, url: string): Promise<void> {
  const { creatorGrant } = await import('../../utils/backendGrants.js');
  const grant = creatorGrant(await scopeFor(req));
  if (grant) await (await import('../services/backendHelpers.js')).upsertRouteTarget(url, grant);
}

// Create route
router.post('/', requirePermission('routes:write'), validateBody(CreateRouteSchema), scopedRouteCreate, async (req, res) => {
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
      enabled,
      brandAllErrors
    } = req.body;

    // Validate required fields
    if (!domainId || !serviceUrl) {
      return res.status(400).json({
        error: 'domainId and serviceUrl are required'
      });
    }

    // Reject a route that collides with an existing one on the same address.
    const duplicate = await findDuplicateRoute({ domainId, subdomain, pathPrefix });
    if (duplicate) {
      return res.status(409).json({
        error: `A route already exists for this host and path on this domain (${duplicate.name}).`
      });
    }

    const routeType = type || 'HTTP';
    const validatedServiceUrl = validateServiceUrl(serviceUrl, routeType);

    // Auto-create a Service if none is linked
    let resolvedServiceId = serviceId || null;
    if (!resolvedServiceId) {
      const routeName = name || `route-${Date.now()}`;
      const { normalizeBackends } = await import('../services/backendHelpers.js');
      const { creatorGrant } = await import('../../utils/backendGrants.js');
      const normalized = await normalizeBackends([{ url: validatedServiceUrl }], { onCreated: creatorGrant(await scopeFor(req)) });
      const autoService = await prisma.service.create({
        data: {
          name: serviceName || routeName,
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
    } else if (newRouteTarget(req)) await grantRouteTarget(req, validatedServiceUrl);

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
        enabled: enabled !== false,
        brandAllErrors: brandAllErrors === true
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
router.put('/:id', scopedRoute, requirePermission('routes:write'), validateBody(UpdateRouteSchema), scopedRouteUpdate, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.route.findUnique({
      where: { id },
      include: { domain: { select: { id: true, traefikId: true } } }
    });

    // Reject a move/edit that would collide with another route's address.
    const finalDomainId = updates.domainId ?? previous?.domainId;
    const finalSubdomain = updates.subdomain ?? previous?.subdomain;
    const finalPathPrefix = updates.pathPrefix !== undefined ? updates.pathPrefix : previous?.pathPrefix;
    if (finalDomainId) {
      const duplicate = await findDuplicateRoute({
        domainId: finalDomainId, subdomain: finalSubdomain, pathPrefix: finalPathPrefix, excludeId: id
      });
      if (duplicate) {
        return res.status(409).json({
          error: `A route already exists for this host and path on this domain (${duplicate.name}).`
        });
      }
    }

    const routeType = updates.type || previous?.type || 'HTTP';
    const validatedServiceUrl = updates.serviceUrl
      ? validateServiceUrl(updates.serviceUrl, routeType)
      : updates.serviceUrl;
    const liveTarget = validatedServiceUrl || previous?.serviceUrl; // G3b: a URL made live unchanged is a new target too
    if (liveTarget && newRouteTarget(req)) await grantRouteTarget(req, liveTarget);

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
        brandAllErrors: updates.brandAllErrors,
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
