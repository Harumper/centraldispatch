import { Router } from 'express';
import prisma from '../../config/database.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import {
  UpdateInstancePositionSchema,
  UpdateInstanceAcmeEmailSchema,
  UpdateInstanceParentSchema,
} from '../../schemas/misc.js';

const router = Router();

// Update instance position (for drag & drop)
router.patch('/instances/:id/position', requirePermission('traefik:write'), validateBody(UpdateInstancePositionSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { positionX, positionY } = req.body;

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: { positionX, positionY }
    });

    res.json(instance);
  } catch (error) {
    console.error('Error updating position:', error);
    res.status(500).json({ error: 'Failed to update position' });
  }
});

// Update ACME email for certificate resolver
router.patch('/instances/:id/acme-email', requirePermission('traefik:write'), validateBody(UpdateInstanceAcmeEmailSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.body;

    if (!email || !email.includes('@') || email.includes('example.com')) {
      return res.status(400).json({ error: 'Valid email required (not example.com)' });
    }

    // Update or create TraefikConfig
    await prisma.traefikConfig.upsert({
      where: { instanceId: id },
      update: { acmeEmail: email },
      create: {
        instanceId: id,
        acmeEmail: email
      }
    });

    // Mark instance as dirty to regenerate config
    await prisma.traefikInstance.update({
      where: { id },
      data: { configDirty: true }
    });

    res.json({ success: true, acmeEmail: email });
  } catch (error) {
    console.error('Error updating ACME email:', error);
    res.status(500).json({ error: 'Failed to update ACME email' });
  }
});

// Set parent instance (for hierarchy connections)
router.patch('/instances/:id/parent', requirePermission('traefik:write'), validateBody(UpdateInstanceParentSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { parentId } = req.body;

    // Prevent self-reference
    if (id === parentId) {
      return res.status(400).json({ error: 'Instance cannot be its own parent' });
    }

    // Get current instance to find old parent BEFORE update
    const currentInstance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { parentId: true }
    });
    const oldParentId = currentInstance?.parentId;

    // Verify parent exists and validate role (Bug #9)
    if (parentId) {
      const parent = await prisma.traefikInstance.findUnique({
        where: { id: parentId }
      });
      if (!parent) {
        return res.status(404).json({ error: 'Parent instance not found' });
      }
      // Parent must be MASTER role to route to children
      if (parent.role !== 'MASTER') {
        return res.status(400).json({
          error: 'Parent instance must have MASTER role. Only a Master can route traffic to child dispatchers.'
        });
      }
    }

    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: {
        parentId: parentId || null,
        configDirty: true  // Mark as dirty when hierarchy changes
      },
      include: {
        parent: true,
        children: true,
        domains: true
      }
    });

    // Auto-apply config for the child instance
    traefikService.autoApplyConfig(id).catch(err => {
      console.error('[Parent Change] Auto-apply child failed:', err);
    });

    // Auto-apply config for new parent if it exists
    if (parentId) {
      traefikService.autoApplyConfig(parentId).catch(err => {
        console.error('[Parent Change] Auto-apply new parent failed:', err);
      });
    }

    // Also update old parent if there was one and it's different from new parent
    if (oldParentId && oldParentId !== parentId) {
      traefikService.autoApplyConfig(oldParentId).catch(err => {
        console.error('[Parent Change] Auto-apply old parent failed:', err);
      });
    }

    res.json(instance);
  } catch (error) {
    console.error('Error setting parent:', error);
    res.status(500).json({ error: 'Failed to set parent' });
  }
});

export default router;
