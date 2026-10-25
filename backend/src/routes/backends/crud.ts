// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backends CRUD — list, get, create, update, delete
 */
import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateBackendSchema, UpdateBackendSchema } from '../../schemas/backend.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { dependencyConflict } from '../../utils/deletionGuard.js';
import { scopeFor, scopeWhere, withScope } from '../../utils/scope.js';
import { clientViews } from '../../eeRegistry.js';
import { scopedBackend } from '../../middleware/scopeGuards.js';
import { scopedBackendCreate, scopedBackendUpdate } from '../../middleware/scopeBodyGuards.js';
import { scopedBackendFull } from '../../middleware/backendGrantGuards.js';
import { creatorGrant, withAccess } from '../../utils/backendGrants.js';

const router = Router();

interface BackendBody {
  name?: string;
  host?: string;
  description?: string | null;
  tags?: string[];
}

// ===========================================
// GET /api/backends
// ===========================================
router.get('/', requirePermission('backends:read'), async (req, res) => {
  try {
    const { tag, reachable, unused, search, includeEphemeral } = req.query;

    const where: Prisma.BackendWhereInput = {};
    // Ephemeral backends (one-off iDRAC/IPMI endpoints) stay out of the
    // production list unless explicitly requested.
    if (includeEphemeral !== 'true') where.ephemeral = false;
    if (tag) where.tags = { has: String(tag) };
    if (reachable === 'true') where.reachable = true;
    if (reachable === 'false') where.reachable = false;
    if (search) {
      const q = String(search);
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { host: { contains: q, mode: 'insensitive' } }
      ];
    }

    const scope = await scopeFor(req);
    let backends = await prisma.backend.findMany({
      where: withScope(where, scopeWhere.backend(scope)),
      // meshNode: name of the VPN machine an off-LAN backend lives on (null = LAN).
      include: { _count: { select: { services: true } }, meshNode: { select: { id: true, name: true, status: true } } },
      orderBy: { createdAt: 'desc' }
    });

    if (unused === 'true') {
      backends = backends.filter((b) => b._count.services === 0);
    }

    const listed = await withAccess(scope, backends); // P1 v2-c: a scoped operator's mode on each
    res.json(scope ? clientViews().redactDeep(listed) : listed);
  } catch (error) {
    console.error('[Backends] List error:', error);
    res.status(500).json({ error: 'Failed to list backends' });
  }
});

// ===========================================
// GET /api/backends/:id
// ===========================================
router.get('/:id', requirePermission('backends:read'), async (req, res) => {
  try {
    const scope = await scopeFor(req);
    const backend = await prisma.backend.findFirst({
      where: withScope({ id: req.params.id }, scopeWhere.backend(scope)), // out of scope = not found (no oracle)
      include: {
        services: {
          include: {
            service: { select: { id: true, name: true, type: true } }
          }
        },
        meshNode: { select: { id: true, name: true, status: true } }
      }
    });
    if (!backend) return res.status(404).json({ error: 'Backend not found' });
    const [shown] = await withAccess(scope, [backend]); // P1 v2-c: a scoped operator's mode on it
    res.json(scope ? clientViews().redactDeep(shown) : shown);
  } catch (error) {
    console.error('[Backends] Get error:', error);
    res.status(500).json({ error: 'Failed to get backend' });
  }
});

// ===========================================
// POST /api/backends  (idempotent on host)
// ===========================================
router.post('/', requirePermission('backends:write'), validateBody(CreateBackendSchema), scopedBackendCreate, async (req, res) => {
  try {
    const { name, host, description, tags } = (req.body as BackendBody) || {};
    if (!name || !host) {
      return res.status(400).json({ error: 'name and host are required' });
    }

    const existing = await prisma.backend.findUnique({ where: { host } });
    if (existing) {
      return res.status(200).json(existing);
    }

    const backend = await prisma.backend.create({
      data: {
        name,
        host,
        description: description || null,
        tags: tags || [],
        createdById: (await scopeFor(req))?.ownerId ?? null // scoped creator: owns it until a service uses it
      }
    });
    await creatorGrant(await scopeFor(req))?.(backend.id); // P1 v2: a scoped operator gets FULL on what it created

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Backend',
      resourceId: backend.id,
      resourceName: backend.name,
      newState: backend,
      userId: req.session?.user?.id
    });

    res.status(201).json(backend);
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'A backend with this name already exists' });
    }
    console.error('[Backends] Create error:', error);
    res.status(500).json({ error: 'Failed to create backend' });
  }
});

// ===========================================
// PUT /api/backends/:id
// ===========================================
router.put('/:id', scopedBackend, scopedBackendFull, requirePermission('backends:write'), validateBody(UpdateBackendSchema), scopedBackendUpdate, async (req, res) => {
  try {
    const { id } = req.params;
    const updates = (req.body as BackendBody) || {};

    const previous = await prisma.backend.findUnique({ where: { id } });
    if (!previous) return res.status(404).json({ error: 'Backend not found' });
    // An off-LAN backend's host IS its machine's VPN address: managed, never typed.
    if (previous.meshNodeId && updates.host !== undefined && updates.host !== previous.host) {
      return res.status(409).json({ error: 'The host of an off-LAN backend is its machine\'s VPN address and cannot be edited', code: 'HOST_MANAGED' });
    }

    const backend = await prisma.backend.update({
      where: { id },
      data: {
        name: updates.name,
        host: updates.host,
        description: updates.description,
        tags: updates.tags
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Backend',
      resourceId: backend.id,
      resourceName: backend.name,
      previousState: previous,
      newState: backend,
      userId: req.session?.user?.id
    });

    // If host changed, re-apply config for every Traefik instance that has a linked service
    if (updates.host && updates.host !== previous.host) {
      const linkedTraefiks = await prisma.domain.findMany({
        where: {
          routes: {
            some: {
              service: {
                backends: { some: { backendId: id } }
              }
            }
          },
          traefikId: { not: null }
        },
        select: { traefikId: true },
        distinct: ['traefikId']
      });
      for (const d of linkedTraefiks) {
        if (d.traefikId) {
          traefikService.autoApplyConfig(d.traefikId).catch((err: Error) => {
            console.error('[Backends] Auto-apply failed:', err);
          });
        }
      }
    }

    res.json(backend);
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return res.status(409).json({ error: 'Another backend already uses this name or host' });
    }
    console.error('[Backends] Update error:', error);
    res.status(500).json({ error: 'Failed to update backend' });
  }
});

// ===========================================
// DELETE /api/backends/:id
// ===========================================
router.delete('/:id', scopedBackend, scopedBackendFull, requirePermission('backends:delete'), async (req, res) => {
  try {
    const { id } = req.params;
    const backend = await prisma.backend.findUnique({
      where: { id },
      include: {
        services: {
          include: { service: { select: { id: true, name: true } } }
        }
      }
    });
    if (!backend) return res.status(404).json({ error: 'Backend not found' });
    // A remote backend owns a VPN cert: only the VPN module may delete it (it revokes first).
    if (backend.meshNodeId) {
      return res.status(409).json({ error: 'A remote backend is deleted through the VPN module (its VPN access is revoked first)', code: 'REMOTE_BACKEND', route: `/api/vpn/backends/${id}` });
    }

    if (backend.services.length > 0) {
      // U2: standard dependency answer (same shape as instances, credentials, presets)
      return dependencyConflict(res, `backend "${backend.name}"`, [{
        kind: 'services', count: backend.services.length,
        items: backend.services.map((j) => ({ id: j.service.id, name: `${j.service.name} (:${j.port})` })),
        hint: 'Detach this backend from these services first.',
      }]);
    }

    await prisma.backend.delete({ where: { id } });
    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.SYSTEM,
      resourceType: 'Backend',
      resourceId: id,
      resourceName: backend.name,
      previousState: backend,
      userId: req.session?.user?.id
    });

    res.json({ message: 'Backend deleted' });
  } catch (error) {
    console.error('[Backends] Delete error:', error);
    res.status(500).json({ error: 'Failed to delete backend' });
  }
});

export default router;
