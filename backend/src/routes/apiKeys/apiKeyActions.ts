/**
 * API Keys Action Routes — Update, Toggle, Delete
 * Mutation operations for existing API keys
 */

import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import { VALID_SCOPES } from './apiKeys.js';

const router = Router();

interface ApiKeyUpdateBody {
  name?: string;
  description?: string | null;
  scopes?: string[];
  allowedIps?: string[];
  expiresAt?: string | null;
}

/**
 * PATCH /api/api-keys/:id
 * Update an API key (name, description, scopes, IPs, expiration)
 */
router.patch('/:id', requirePermission('api-keys:write'), async (req, res) => {
  try {
    const { name, description, scopes, allowedIps, expiresAt } = req.body as ApiKeyUpdateBody;
    const userId = req.session?.user?.id || 'system';

    const existing = await prisma.apiKey.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'API Key not found' });
    }

    const updateData: Prisma.ApiKeyUpdateInput = {};

    if (name !== undefined) {
      if (!name.trim()) {
        return res.status(400).json({ error: 'Name cannot be empty' });
      }
      updateData.name = name.trim();
    }

    if (description !== undefined) {
      updateData.description = description?.trim() || null;
    }

    if (scopes !== undefined) {
      const invalidScopes = scopes.filter((s: string) => !VALID_SCOPES.includes(s));
      if (invalidScopes.length > 0) {
        return res.status(400).json({
          error: `Invalid scopes: ${invalidScopes.join(', ')}`,
          validScopes: VALID_SCOPES
        });
      }
      updateData.scopes = scopes;
    }

    if (allowedIps !== undefined) {
      updateData.allowedIps = allowedIps;
    }

    if (expiresAt !== undefined) {
      updateData.expiresAt = expiresAt ? new Date(expiresAt) : null;
    }

    const updated = await prisma.apiKey.update({
      where: { id: req.params.id },
      data: updateData,
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        allowedIps: true,
        expiresAt: true,
        description: true,
        isActive: true,
        updatedAt: true
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'ApiKey',
      resourceId: existing.id,
      resourceName: updated.name,
      previousState: {
        name: existing.name,
        scopes: existing.scopes,
        allowedIps: existing.allowedIps
      },
      newState: updateData,
      userId,
      ipAddress: req.ip
    });

    res.json(updated);
  } catch (error) {
    console.error('Error updating API key:', error);
    res.status(500).json({ error: 'Failed to update API key' });
  }
});

/**
 * PATCH /api/api-keys/:id/toggle
 * Enable or disable an API key
 */
router.patch('/:id/toggle', requirePermission('api-keys:write'), async (req, res) => {
  try {
    const userId = req.session?.user?.id || 'system';

    const existing = await prisma.apiKey.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'API Key not found' });
    }

    const updated = await prisma.apiKey.update({
      where: { id: req.params.id },
      data: { isActive: !existing.isActive }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'ApiKey',
      resourceId: existing.id,
      resourceName: existing.name,
      previousState: { isActive: existing.isActive },
      newState: { isActive: updated.isActive },
      userId,
      ipAddress: req.ip
    });

    res.json({
      id: updated.id,
      name: updated.name,
      isActive: updated.isActive,
      message: updated.isActive ? 'API Key enabled' : 'API Key disabled'
    });
  } catch (error) {
    console.error('Error toggling API key:', error);
    res.status(500).json({ error: 'Failed to toggle API key' });
  }
});

/**
 * DELETE /api/api-keys/:id
 * Revoke (delete) an API key
 */
router.delete('/:id', requirePermission('api-keys:delete'), async (req, res) => {
  try {
    const userId = req.session?.user?.id || 'system';

    const existing = await prisma.apiKey.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'API Key not found' });
    }

    await prisma.apiKey.delete({
      where: { id: req.params.id }
    });

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.SYSTEM,
      resourceType: 'ApiKey',
      resourceId: existing.id,
      resourceName: existing.name,
      previousState: {
        name: existing.name,
        scopes: existing.scopes,
        usageCount: existing.usageCount
      },
      userId,
      ipAddress: req.ip
    });

    res.json({
      message: 'API Key revoked successfully',
      id: existing.id,
      name: existing.name
    });
  } catch (error) {
    console.error('Error deleting API key:', error);
    res.status(500).json({ error: 'Failed to delete API key' });
  }
});

export default router;
