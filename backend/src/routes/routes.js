import { Router } from 'express';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import traefikService from '../services/traefikService.js';
import corazaService from '../services/corazaService.js';

const router = Router();

/**
 * Auto-redeploy WAF container when routes change
 * This updates the Caddyfile with new route-specific WAF rules
 */
async function autoRedeployWafIfNeeded(traefikId) {
  if (!traefikId) return;

  try {
    const dispatcher = await prisma.traefikInstance.findUnique({
      where: { id: traefikId },
      select: { wafEnabled: true, wafContainerName: true, name: true }
    });

    // Only redeploy if WAF is enabled and container exists
    if (dispatcher?.wafEnabled && dispatcher?.wafContainerName) {
      console.log(`[Route Change] Auto-redeploying WAF for dispatcher ${dispatcher.name}`);
      await corazaService.redeploy(traefikId);
    }
  } catch (err) {
    console.error('[Route Change] Auto-redeploy WAF failed:', err.message);
  }
}

// Get all routes
router.get('/', async (req, res) => {
  try {
    const { domainId, enabled } = req.query;

    const where = {};
    if (domainId) where.domainId = domainId;
    if (enabled !== undefined) where.enabled = enabled === 'true';

    const routes = await prisma.route.findMany({
      where,
      include: {
        domain: {
          select: { id: true, name: true }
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
router.post('/', async (req, res) => {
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

    // Validate URL protocol based on route type
    const routeType = type || 'HTTP';
    let validatedServiceUrl = serviceUrl;

    if (routeType === 'HTTP') {
      // HTTP routes must use http:// or https:// protocol
      if (serviceUrl.startsWith('tcp://') || serviceUrl.startsWith('udp://')) {
        // Auto-convert tcp:// to http:// for HTTP routes
        validatedServiceUrl = serviceUrl.replace(/^tcp:\/\//, 'http://').replace(/^udp:\/\//, 'http://');
      } else if (!serviceUrl.startsWith('http://') && !serviceUrl.startsWith('https://')) {
        // Add http:// if no protocol specified
        validatedServiceUrl = `http://${serviceUrl}`;
      }
    } else if (routeType === 'TCP') {
      // TCP routes should use tcp:// or just host:port
      if (serviceUrl.startsWith('http://') || serviceUrl.startsWith('https://')) {
        // Strip http(s):// for TCP routes
        validatedServiceUrl = serviceUrl.replace(/^https?:\/\//, 'tcp://');
      } else if (!serviceUrl.startsWith('tcp://')) {
        validatedServiceUrl = `tcp://${serviceUrl}`;
      }
    } else if (routeType === 'UDP') {
      // UDP routes should use udp:// or just host:port
      if (!serviceUrl.startsWith('udp://')) {
        validatedServiceUrl = `udp://${serviceUrl.replace(/^.*:\/\//, '')}`;
      }
    }

    const route = await prisma.route.create({
      data: {
        name: name || `route-${Date.now()}`,
        domainId,
        serviceId: serviceId || null,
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
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.route.findUnique({ where: { id } });

    // Validate URL protocol based on route type if serviceUrl is being updated
    let validatedServiceUrl = updates.serviceUrl;
    const routeType = updates.type || previous?.type || 'HTTP';

    if (validatedServiceUrl) {
      if (routeType === 'HTTP') {
        if (validatedServiceUrl.startsWith('tcp://') || validatedServiceUrl.startsWith('udp://')) {
          validatedServiceUrl = validatedServiceUrl.replace(/^tcp:\/\//, 'http://').replace(/^udp:\/\//, 'http://');
        } else if (!validatedServiceUrl.startsWith('http://') && !validatedServiceUrl.startsWith('https://')) {
          validatedServiceUrl = `http://${validatedServiceUrl}`;
        }
      } else if (routeType === 'TCP') {
        if (validatedServiceUrl.startsWith('http://') || validatedServiceUrl.startsWith('https://')) {
          validatedServiceUrl = validatedServiceUrl.replace(/^https?:\/\//, 'tcp://');
        } else if (!validatedServiceUrl.startsWith('tcp://')) {
          validatedServiceUrl = `tcp://${validatedServiceUrl}`;
        }
      } else if (routeType === 'UDP') {
        if (!validatedServiceUrl.startsWith('udp://')) {
          validatedServiceUrl = `udp://${validatedServiceUrl.replace(/^.*:\/\//, '')}`;
        }
      }
    }

    const route = await prisma.route.update({
      where: { id },
      data: {
        name: updates.name,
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
        wafCustomRules: updates.wafCustomRules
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

    res.json(route);
  } catch (error) {
    console.error('Error updating route:', error);
    res.status(500).json({ error: 'Failed to update route' });
  }
});

// Toggle route enabled/disabled
router.patch('/:id/toggle', async (req, res) => {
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
router.delete('/:id', async (req, res) => {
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

    await prisma.route.delete({ where: { id } });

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
router.post('/bulk', async (req, res) => {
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
