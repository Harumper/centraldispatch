// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Instance Mutation Routes
 * Handles creating and updating Traefik instances (POST / PUT).
 * Extracted from instances.ts to keep file sizes manageable.
 */

import { Router, Request, Response } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateTraefikInstanceSchema, UpdateTraefikInstanceSchema } from '../../schemas/traefikInstance.js';
import { findPortConflicts, portConflictBody } from '../../services/traefik/portConflicts.js';
import { defaultEntryPointRows, followedEntryPointPorts } from '../../services/traefik/portBindings.js';
import { roleChangeRefusal } from '../../services/traefik/dispatcherTls/consistencyGuards.js';

const router = Router();

// Base host port for Traefik Prometheus metrics. New instances get the first
// free port from here, keeping a compact, logical 231xx sequence.
const METRICS_PORT_BASE = Number(process.env.METRICS_PORT_BASE) || 23100;

/** First unused metrics host port from the base. */
async function nextFreeMetricsPort(): Promise<number> {
  const rows = await prisma.traefikInstance.findMany({
    where: { metricsPort: { not: null } },
    select: { metricsPort: true },
  });
  const used = new Set(rows.map(r => r.metricsPort));
  let port = METRICS_PORT_BASE;
  while (used.has(port)) port++;
  return port;
}

/**
 * Validate that a port number is between 1 and 65535.
 * Throws if invalid.
 */
function validatePort(port: string | number | undefined | null, portName: string): void {
  if (port !== undefined && port !== null && port !== '') {
    const portNum = parseInt(String(port));
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error(`${portName} must be between 1 and 65535`);
    }
  }
}

/**
 * Validate that a parent instance exists and has MASTER role.
 * Returns null if valid, or a { status, error } object to send as response.
 */
async function validateParent(parentId: string): Promise<{ status: number; error: string } | null> {
  const parent = await prisma.traefikInstance.findUnique({
    where: { id: parentId }
  });

  if (!parent) {
    return { status: 404, error: 'Parent instance not found' };
  }

  if (parent.role !== 'MASTER') {
    return {
      status: 400,
      error: 'Parent instance must have MASTER role. Only a Master can route to child dispatchers.'
    };
  }

  return null;
}

// Create new Traefik instance
router.post('/instances', requirePermission('traefik:write'), validateBody(CreateTraefikInstanceSchema), async (req: Request, res: Response) => {
  try {
    const {
      name,
      description,
      role,
      parentId,
      httpPort,
      httpsPort,
      dashboardPort,
      metricsPort,
      positionX,
      positionY,
      dockerEnabled,
      dockerExposedByDefault,
      wafEnabled,
      wafMode,
      wafLevel
    } = req.body;

    // Brique 4: the WAF is per domain — an instance is created without it (its flag is derived from its domains)
    if (wafEnabled || wafMode || wafLevel) return res.status(409).json({ error: 'The WAF is configured per domain now: set it on the domains', code: 'WAF_PER_DOMAIN' });
    validatePort(httpPort, 'HTTP port');
    validatePort(httpsPort, 'HTTPS port');
    validatePort(dashboardPort, 'Dashboard port');
    validatePort(metricsPort, 'Metrics port');

    if (parentId) {
      const parentError = await validateParent(parentId);
      if (parentError) {
        return res.status(parentError.status).json({ error: parentError.error });
      }
    }

    const containerName = `traefik-${name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

    // Auto-assign the next free metrics port if none was provided, so new
    // instances are scraped by Prometheus (http_sd) without manual setup.
    const resolvedMetricsPort = metricsPort ?? await nextFreeMetricsPort();
    // Single Docker host: a port already published by another instance would break this deployment.
    const conflicts = await findPortConflicts({ role: role || 'DISPATCHER', parentId: parentId ?? null, httpPort: httpPort || 80, httpsPort: httpsPort || 443, dashboardPort: dashboardPort ?? null, metricsPort: resolvedMetricsPort ?? null, entryPoints: [] });
    if (conflicts.length > 0) return res.status(409).json(portConflictBody(conflicts));

    const instance = await prisma.traefikInstance.create({
      data: {
        name,
        description,
        role: role || 'DISPATCHER',
        parentId,
        containerName,
        httpPort: httpPort || 80,
        httpsPort: httpsPort || 443,
        dashboardPort,
        metricsPort: resolvedMetricsPort,
        positionX: positionX || 0,
        positionY: positionY || 0,
        dockerEnabled: dockerEnabled || false,
        dockerExposedByDefault: dockerExposedByDefault || false,
        config: {
          create: {
            staticConfig: {},
            dynamicConfig: {},
            entrypoints: [
              { name: 'web', address: ':80' },
              { name: 'websecure', address: ':443' }
            ]
          }
        },
        // Parentless (Master / standalone): real web + websecure on the form's ports, so Traefik
        // listens on them and Docker publishes port:port. Same static config as the former
        // fallback (no forwarded headers); only a Master binds a resolver (a standalone keeps
        // not emitting ACME, as before).
        ...(!parentId ? { entryPoints: { create: defaultEntryPointRows(
          { httpPort: httpPort || 80, httpsPort: httpsPort || 443 },
          { certResolver: (role || 'DISPATCHER') === 'MASTER' ? 'letsencrypt' : null, forwardedHeaders: false },
        ) } } : {})
      },
      include: { config: true, entryPoints: true }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: instance.id,
      resourceName: instance.name,
      newState: instance,
      userId: req.session?.user?.id,
      userEmail: req.session?.user?.email
    });

    if (parentId) {
      traefikService.autoApplyConfig(parentId).catch(err => {
        console.error('[Instance Create] Auto-apply parent failed:', err);
      });
    }

    res.status(201).json(instance);
  } catch (error) {
    console.error('Error creating instance:', error);
    res.status(500).json({ error: 'Failed to create instance' });
  }
});

// Update instance
router.put('/instances/:id', requirePermission('traefik:write'), validateBody(UpdateTraefikInstanceSchema), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const previous = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { children: true, entryPoints: { select: { id: true, name: true, port: true, transport: true } } }
    });

    if (!previous) {
      return res.status(404).json({ error: 'Instance not found' });
    }
    // web / websecure that follow httpPort / httpsPort move with them (else the change never applies).
    const followed = followedEntryPointPorts(previous, updates);
    const nextEntryPoints = previous.entryPoints.map((ep) => ({ ...ep, port: followed.find((f) => f.id === ep.id)?.port ?? ep.port }));

    if (updates.httpPort) validatePort(updates.httpPort, 'HTTP port');
    if (updates.httpsPort) validatePort(updates.httpsPort, 'HTTPS port');
    if (updates.dashboardPort) validatePort(updates.dashboardPort, 'Dashboard port');
    if (updates.metricsPort) validatePort(updates.metricsPort, 'Metrics port');

    // Validate role change
    if (updates.role && updates.role !== previous.role) {
      if (previous.role === 'MASTER' && previous.children.length > 0) {
        return res.status(400).json({
          error: 'Cannot change role from MASTER to DISPATCHER: instance has child dispatchers. Remove children first.'
        });
      }
      if (updates.role === 'MASTER' && previous.parentId) {
        return res.status(400).json({
          error: 'Cannot change role to MASTER: instance has a parent. A Master cannot have a parent.'
        });
      }
    }

    // Validate parent change
    if (updates.parentId && updates.parentId !== previous.parentId) {
      const parentError = await validateParent(updates.parentId);
      if (parentError) {
        return res.status(parentError.status).json({ error: parentError.error });
      }
    }

    // Track 1 lot 2-bis: a role / parent change re-validates the domains terminating here, in the TARGET state.
    const roleTouched = (updates.role !== undefined && updates.role !== previous.role) || (updates.parentId !== undefined && updates.parentId !== previous.parentId);
    const roleConflict = roleTouched ? await roleChangeRefusal(id, { role: updates.role ?? previous.role, parentId: updates.parentId !== undefined ? updates.parentId : previous.parentId, wafEnabled: updates.wafEnabled ?? previous.wafEnabled }) : null;
    if (roleConflict) return res.status(409).json(roleConflict);

    // Port conflicts, only when something that changes the published ports is touched (legacy data never blocks a rename).
    if (['httpPort', 'httpsPort', 'dashboardPort', 'metricsPort', 'role', 'parentId'].some((k) => updates[k] !== undefined)) {
      const pick = <T,>(v: T | undefined, fallback: T): T => (v === undefined ? fallback : v);
      const conflicts = await findPortConflicts({
        role: pick(updates.role, previous.role), parentId: pick(updates.parentId, previous.parentId),
        httpPort: pick(updates.httpPort, previous.httpPort), httpsPort: pick(updates.httpsPort, previous.httpsPort),
        dashboardPort: pick(updates.dashboardPort, previous.dashboardPort), metricsPort: pick(updates.metricsPort, previous.metricsPort),
        entryPoints: nextEntryPoints,
      }, id);
      if (conflicts.length > 0) return res.status(409).json(portConflictBody(conflicts));
    }

    // Brique 4: the WAF is per domain (lot 2's guard moved to PUT /domains/:id/waf) — never silently ignored here.
    const wafChange = (updates.wafEnabled !== undefined && updates.wafEnabled !== previous.wafEnabled) || (updates.wafMode && updates.wafMode !== previous.wafMode) || (updates.wafLevel && updates.wafLevel !== previous.wafLevel);
    if (wafChange) return res.status(409).json({ error: 'The WAF is configured per domain now: set it on the domains', code: 'WAF_PER_DOMAIN' });
    const moves = followed.map((f) => prisma.entryPoint.update({ where: { id: f.id }, data: { port: f.port } }));
    const updated = await prisma.$transaction([...moves, prisma.traefikInstance.update({
      where: { id },
      data: {
        name: updates.name,
        description: updates.description,
        role: updates.role,
        parentId: updates.parentId,
        httpPort: updates.httpPort,
        httpsPort: updates.httpsPort,
        dashboardPort: updates.dashboardPort,
        metricsPort: updates.metricsPort,
        positionX: updates.positionX,
        positionY: updates.positionY,
        dockerEnabled: updates.dockerEnabled,
        dockerExposedByDefault: updates.dockerExposedByDefault,
      },
      include: { config: true }
    })]);
    const instance = updated[updated.length - 1] as Awaited<ReturnType<typeof prisma.traefikInstance.update>>;

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: instance.id,
      resourceName: instance.name,
      previousState: previous,
      newState: instance,
      userId: req.session?.user?.id
    });

    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[Instance Update] Auto-apply failed:', err);
    });

    if (instance.parentId) {
      traefikService.autoApplyConfig(instance.parentId).catch(err => {
        console.error('[Instance Update] Auto-apply parent failed:', err);
      });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error updating instance:', error);
    res.status(500).json({ error: 'Failed to update instance' });
  }
});

export default router;
