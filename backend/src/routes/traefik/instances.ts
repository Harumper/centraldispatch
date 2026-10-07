// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Instance Routes
 * Handles reading and deleting Traefik instances (GET / DELETE).
 * Create and update operations are in instanceMutations.ts.
 *
 * Both routers are merged here so the parent module can import
 * a single default router from this file (facade pattern).
 */

import { Router, Request, Response } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import mutationsRouter from './instanceMutations.js';
import traefikService from '../../services/traefikService.js';
import wafService from '../../services/wafService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { dependencyConflict } from '../../utils/deletionGuard.js';
import { scopeFor, scopeWhere, withScope } from '../../utils/scope.js';
import { clientInstance, clientInstanceList } from '../../ee/delegation/scopeRedact.js';

const router = Router();

// Mount mutation routes (POST, PUT) from the extracted module
router.use(mutationsRouter);

// Get all Traefik instances
router.get('/instances', async (req: Request, res: Response) => {
  try {
    const scope = await scopeFor(req);
    const instances = await prisma.traefikInstance.findMany({
      where: scopeWhere.instance(scope),
      include: {
        domains: true,
        children: true,
        config: true,
        entryPoints: true
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(scope ? await clientInstanceList(instances, scope) : instances);
  } catch (error) {
    console.error('Error fetching instances:', error);
    res.status(500).json({ error: 'Failed to fetch instances' });
  }
});

// Get instance by ID
router.get('/instances/:id', async (req: Request, res: Response) => {
  try {
    const scope = await scopeFor(req);
    const instance = await prisma.traefikInstance.findFirst({
      where: withScope({ id: req.params.id }, scopeWhere.instance(scope)), // out of scope = not found (no oracle)
      include: {
        domains: {
          include: { routes: true }
        },
        children: true,
        parent: true,
        config: true,
        entryPoints: {
          orderBy: { port: 'asc' }
        }
      }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    res.json(scope ? clientInstance(instance, scope) : instance);
  } catch (error) {
    console.error('Error fetching instance:', error);
    res.status(500).json({ error: 'Failed to fetch instance' });
  }
});

// Delete instance
router.delete('/instances/:id', requirePermission('traefik:delete'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { domains: true, children: true, parent: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // U2: detach-first, like backends. The UI already disables the button while
    // domains are assigned; the API now refuses too (it used to detach them silently,
    // leaving every domain of a dispatcher unrouted).
    if (instance.children.length > 0 || instance.domains.length > 0) {
      const deps = [];
      if (instance.children.length > 0) deps.push({ kind: 'child instances', count: instance.children.length, items: instance.children.map(c => ({ id: c.id, name: c.name })), hint: 'Delete or re-parent the child dispatchers first.' });
      if (instance.domains.length > 0) deps.push({ kind: 'domains', count: instance.domains.length, items: instance.domains.map(d => ({ id: d.id, name: d.name })), hint: 'Reassign or detach these domains first.' });
      return dependencyConflict(res, `instance "${instance.name}"`, deps);
    }

    // WAF sidecar first: without this, the WAF container survives its dispatcher
    // (and keeps the cd-ctrl network from being removed below). force: the parent
    // re-apply is handled by this flow anyway (configDirty at the end) — a flip
    // failure must not block the deletion.
    if (instance.wafContainerName) {
      try {
        await wafService.undeploy(id, { force: true });
      } catch (wafErr) {
        console.warn(`[Instance Delete] WAF undeploy failed for ${instance.containerName}:`, (wafErr as Error).message);
      }
    }

    // Remove the Docker container FIRST, DB rows second. Order matters: a real
    // Docker error aborts here (the $transaction below never runs), so the DB
    // stays consistent and no container is orphaned. A container that is already
    // gone is a no-op inside removeInstanceContainer (warn + continue), so a
    // stale instance remains deletable.
    try {
      await traefikService.removeInstanceContainer(instance.containerName);
    } catch (dockerError) {
      // Distinct from a DB failure: the instance is STILL in the database
      // (transaction never ran) and the operation is safely retryable.
      console.error(`[Instance Delete] Docker removal failed for ${instance.containerName}:`, dockerError);
      return res.status(500).json({
        error: `Failed to remove container, instance NOT deleted: ${(dockerError as Error).message}`,
        code: 'CONTAINER_REMOVAL_FAILED'
      });
    }

    // A2-NETLIFE: tear down the dispatcher's app-owned cd-ctrl (detach the Master
    // hot, then remove the network only if no non-Master container remains). Never
    // touches cd-ext-*. Best-effort — a cleanup failure must not block the deletion.
    try {
      await traefikService.teardownInstanceNetwork(instance);
    } catch (netErr) {
      console.warn(`[A2-NETLIFE] network teardown failed for ${instance.containerName}:`, (netErr as Error).message);
    }

    // Detach domains, delete config and instance atomically
    await prisma.$transaction([
      prisma.domain.updateMany({ where: { traefikId: id }, data: { traefikId: null } }),
      prisma.traefikConfig.deleteMany({ where: { instanceId: id } }),
      prisma.traefikInstance.delete({ where: { id } })
    ]);

    // Mark parent as dirty (outside transaction — different entity)
    if (instance.parent) {
      await prisma.traefikInstance.update({
        where: { id: instance.parent.id },
        data: { configDirty: true }
      }).catch(err => {
        console.warn('[Instance Delete] Failed to mark parent dirty:', (err as Error).message);
      });
    }

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      resourceName: instance.name,
      previousState: instance,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting instance:', error);
    res.status(500).json({ error: 'Failed to delete instance' });
  }
});

export default router;
