// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { CreateEntryPointSchema, UpdateEntryPointSchema } from '../../schemas/traefikEntryPoint.js';
import { findPortConflicts, portConflictBody } from '../../services/traefik/portConflicts.js';

const router = Router();

// Get all entry points for an instance
router.get('/instances/:id/entrypoints', async (req, res) => {
  try {
    const entryPoints = await prisma.entryPoint.findMany({
      where: { traefikId: req.params.id },
      orderBy: { port: 'asc' }
    });
    res.json(entryPoints);
  } catch (error) {
    console.error('Error fetching entry points:', error);
    res.status(500).json({ error: 'Failed to fetch entry points' });
  }
});

// Create entry point
router.post('/instances/:id/entrypoints', requirePermission('traefik:write'), validateBody(CreateEntryPointSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      port,
      transport,
      routingMode,
      tlsEnabled,
      certResolver,
      proxyProtocol,
      forwardedHeaders,
      readTimeoutSec,
      writeTimeoutSec,
      idleTimeoutSec,
      description
    } = req.body;

    // Validate required fields
    if (!name || !port) {
      return res.status(400).json({ error: 'Name and port are required' });
    }

    // Validate port range (Bug #6)
    const portNum = parseInt(port);
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      return res.status(400).json({ error: 'Port must be between 1 and 65535' });
    }

    // Check if instance exists
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { parent: true, entryPoints: { select: { port: true, transport: true } } }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Prevent entry points for internal dispatchers (Bug #2 - CRITICAL)
    if (instance.role === 'DISPATCHER' && instance.parentId) {
      return res.status(400).json({
        error: 'Cannot add entry points to a dispatcher with a parent Master. ' +
               'Entry points are managed by the parent Master instance, which handles TLS termination and routing.'
      });
    }

    // The new entry point becomes a published host port: refuse a clash with another instance.
    const conflicts = await findPortConflicts({ ...instance, entryPoints: [...instance.entryPoints, { port: portNum, transport: transport || 'TCP' }] }, instance.id);
    if (conflicts.length > 0) return res.status(409).json(portConflictBody(conflicts));

    const entryPoint = await prisma.entryPoint.create({
      data: {
        traefikId: id,
        name,
        port: parseInt(port),
        transport: transport || 'TCP',
        routingMode: routingMode || 'HTTP',
        tlsEnabled: tlsEnabled || false,
        certResolver,
        proxyProtocol: proxyProtocol || false,
        forwardedHeaders: forwardedHeaders !== false,
        readTimeoutSec,
        writeTimeoutSec,
        idleTimeoutSec,
        description
      }
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: entryPoint.id,
      resourceName: `${instance.name}:${name}`,
      newState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[EntryPoint Create] Auto-apply failed:', err);
    });

    res.status(201).json(entryPoint);
  } catch (error) {
    console.error('Error creating entry point:', error);
    if ((error as { code?: string }).code === 'P2002') {
      res.status(400).json({ error: 'Entry point name or port already exists for this instance' });
    } else {
      res.status(500).json({ error: 'Failed to create entry point' });
    }
  }
});

// Update entry point
router.put('/instances/:id/entrypoints/:epId', requirePermission('traefik:write'), validateBody(UpdateEntryPointSchema), async (req, res) => {
  try {
    const { epId } = req.params;
    const updates = req.body;

    const previous = await prisma.entryPoint.findUnique({ where: { id: epId } });

    if (!previous) {
      return res.status(404).json({ error: 'Entry point not found' });
    }
    if (updates.port !== undefined || updates.transport !== undefined) {
      const owner = await prisma.traefikInstance.findUnique({ where: { id: previous.traefikId }, include: { entryPoints: { select: { id: true, port: true, transport: true } } } });
      if (owner) {
        const eps = owner.entryPoints.map((ep) => (ep.id === epId ? { port: updates.port ? parseInt(updates.port) : ep.port, transport: updates.transport ?? ep.transport } : ep));
        const conflicts = await findPortConflicts({ ...owner, entryPoints: eps }, owner.id);
        if (conflicts.length > 0) return res.status(409).json(portConflictBody(conflicts));
      }
    }

    const entryPoint = await prisma.entryPoint.update({
      where: { id: epId },
      data: {
        name: updates.name,
        port: updates.port ? parseInt(updates.port) : undefined,
        transport: updates.transport,
        routingMode: updates.routingMode,
        tlsEnabled: updates.tlsEnabled,
        certResolver: updates.certResolver,
        proxyProtocol: updates.proxyProtocol,
        forwardedHeaders: updates.forwardedHeaders,
        readTimeoutSec: updates.readTimeoutSec,
        writeTimeoutSec: updates.writeTimeoutSec,
        idleTimeoutSec: updates.idleTimeoutSec,
        description: updates.description
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: entryPoint.id,
      resourceName: entryPoint.name,
      previousState: previous,
      newState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(entryPoint.traefikId).catch(err => {
      console.error('[EntryPoint Update] Auto-apply failed:', err);
    });

    res.json(entryPoint);
  } catch (error) {
    console.error('Error updating entry point:', error);
    if ((error as { code?: string }).code === 'P2002') {
      res.status(400).json({ error: 'Entry point name or port already exists' });
    } else {
      res.status(500).json({ error: 'Failed to update entry point' });
    }
  }
});

// Delete entry point
router.delete('/instances/:id/entrypoints/:epId', requirePermission('traefik:write'), async (req, res) => {
  try {
    const { epId } = req.params;

    const entryPoint = await prisma.entryPoint.findUnique({
      where: { id: epId }
    });

    if (!entryPoint) {
      return res.status(404).json({ error: 'Entry point not found' });
    }

    const traefikIdToUpdate = entryPoint.traefikId;

    await prisma.entryPoint.delete({ where: { id: epId } });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'EntryPoint',
      resourceId: epId,
      resourceName: entryPoint.name,
      previousState: entryPoint,
      userId: req.session?.user?.id
    });

    // Auto-apply config
    traefikService.autoApplyConfig(traefikIdToUpdate).catch(err => {
      console.error('[EntryPoint Delete] Auto-apply failed:', err);
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting entry point:', error);
    res.status(500).json({ error: 'Failed to delete entry point' });
  }
});

// Bulk create default entry points for an instance
router.post('/instances/:id/entrypoints/defaults', requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;

    // Check if instance exists
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { entryPoints: true, parent: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Prevent default entry points for internal dispatchers (Bug #4)
    if (instance.role === 'DISPATCHER' && instance.parentId) {
      return res.status(400).json({
        error: 'Cannot create default entry points for a dispatcher with a parent Master. ' +
               'Internal dispatchers receive HTTP traffic from the Master, which handles all TLS termination and routing. ' +
               'Configure entry points on the parent Master instead.'
      });
    }

    // Only create if no entry points exist
    if (instance.entryPoints.length > 0) {
      return res.status(400).json({ error: 'Entry points already exist for this instance' });
    }

    // Create default HTTP and HTTPS entry points
    await prisma.entryPoint.createMany({
      data: [
        {
          traefikId: id,
          name: 'web',
          port: instance.httpPort || 80,
          transport: 'TCP',
          routingMode: 'HTTP',
          description: 'HTTP traffic'
        },
        {
          traefikId: id,
          name: 'websecure',
          port: instance.httpsPort || 443,
          transport: 'TCP',
          routingMode: 'HTTPS',
          tlsEnabled: true,
          certResolver: 'letsencrypt',
          description: 'HTTPS traffic with TLS'
        }
      ]
    });

    const entryPoints = await prisma.entryPoint.findMany({
      where: { traefikId: id },
      orderBy: { port: 'asc' }
    });

    // Auto-apply config
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[EntryPoint Defaults] Auto-apply failed:', err);
    });

    res.status(201).json(entryPoints);
  } catch (error) {
    console.error('Error creating default entry points:', error);
    res.status(500).json({ error: 'Failed to create default entry points' });
  }
});

export default router;
