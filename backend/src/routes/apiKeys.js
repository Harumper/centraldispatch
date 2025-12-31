/**
 * API Keys Management Routes
 * CRUD operations for API Keys used by external services (GridIPAM, scripts, etc.)
 */

import { Router } from 'express';
import crypto from 'crypto';
import prisma from '../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';

const router = Router();

// Valid scopes that can be assigned to API keys
const VALID_SCOPES = [
  'export:read',        // Read all export endpoints
  'export:containers',  // Read containers only
  'export:services',    // Read services only
  'export:routes',      // Read routes only
  'export:networks'     // Read Docker networks
];

/**
 * Generate a secure API key
 * Format: tm_sk_{64 hex chars}
 */
function generateApiKey() {
  const randomPart = crypto.randomBytes(32).toString('hex');
  const token = `tm_sk_${randomPart}`;
  const prefix = token.slice(0, 14); // tm_sk_ + 8 chars
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, prefix, hash };
}

/**
 * GET /api/api-keys
 * List all API keys (without exposing the actual tokens)
 */
router.get('/', async (req, res) => {
  try {
    const keys = await prisma.apiKey.findMany({
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        allowedIps: true,
        expiresAt: true,
        description: true,
        createdBy: true,
        isActive: true,
        lastUsedAt: true,
        lastUsedIp: true,
        usageCount: true,
        createdAt: true,
        updatedAt: true
        // keyHash is NOT included for security
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(keys);
  } catch (error) {
    console.error('Error fetching API keys:', error);
    res.status(500).json({ error: 'Failed to fetch API keys' });
  }
});

/**
 * GET /api/api-keys/:id
 * Get a single API key details
 */
router.get('/:id', async (req, res) => {
  try {
    const key = await prisma.apiKey.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        allowedIps: true,
        expiresAt: true,
        description: true,
        createdBy: true,
        isActive: true,
        lastUsedAt: true,
        lastUsedIp: true,
        usageCount: true,
        createdAt: true,
        updatedAt: true
      }
    });

    if (!key) {
      return res.status(404).json({ error: 'API Key not found' });
    }

    res.json(key);
  } catch (error) {
    console.error('Error fetching API key:', error);
    res.status(500).json({ error: 'Failed to fetch API key' });
  }
});

/**
 * POST /api/api-keys
 * Create a new API key
 */
router.post('/', async (req, res) => {
  try {
    const {
      name,
      scopes = ['export:read'],
      allowedIps = [],
      expiresAt,
      description
    } = req.body;

    const userId = req.session?.user?.id || 'system';

    // Validate name
    if (!name?.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    // Validate scopes
    const invalidScopes = scopes.filter(s => !VALID_SCOPES.includes(s));
    if (invalidScopes.length > 0) {
      return res.status(400).json({
        error: `Invalid scopes: ${invalidScopes.join(', ')}`,
        validScopes: VALID_SCOPES
      });
    }

    // Validate IPs format
    if (allowedIps.length > 0) {
      const ipRegex = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;
      const invalidIps = allowedIps.filter(ip => !ipRegex.test(ip));
      if (invalidIps.length > 0) {
        return res.status(400).json({
          error: `Invalid IP format: ${invalidIps.join(', ')}`,
          expected: '192.168.1.1 or 192.168.1.0/24'
        });
      }
    }

    // Validate expiration date
    let parsedExpiresAt = null;
    if (expiresAt) {
      parsedExpiresAt = new Date(expiresAt);
      if (isNaN(parsedExpiresAt.getTime())) {
        return res.status(400).json({ error: 'Invalid expiration date' });
      }
      if (parsedExpiresAt < new Date()) {
        return res.status(400).json({ error: 'Expiration date must be in the future' });
      }
    }

    // Generate the API key
    const { token, prefix, hash } = generateApiKey();

    // Create in database
    const apiKey = await prisma.apiKey.create({
      data: {
        name: name.trim(),
        keyPrefix: prefix,
        keyHash: hash,
        scopes,
        allowedIps,
        expiresAt: parsedExpiresAt,
        description: description?.trim() || null,
        createdBy: userId
      }
    });

    // Audit log
    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'ApiKey',
      resourceId: apiKey.id,
      resourceName: name,
      newState: {
        name,
        scopes,
        allowedIps,
        expiresAt: parsedExpiresAt
      },
      userId,
      ipAddress: req.ip
    });

    // Return the token ONLY ONCE at creation
    res.status(201).json({
      id: apiKey.id,
      name: apiKey.name,
      token,  // ⚠️ Only shown at creation!
      prefix: apiKey.keyPrefix,
      scopes: apiKey.scopes,
      allowedIps: apiKey.allowedIps,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
      message: 'Save this token now. It will not be shown again.'
    });
  } catch (error) {
    console.error('Error creating API key:', error);
    res.status(500).json({ error: 'Failed to create API key' });
  }
});

/**
 * PATCH /api/api-keys/:id
 * Update an API key (name, description, scopes, IPs, expiration)
 */
router.patch('/:id', async (req, res) => {
  try {
    const { name, description, scopes, allowedIps, expiresAt } = req.body;
    const userId = req.session?.user?.id || 'system';

    const existing = await prisma.apiKey.findUnique({
      where: { id: req.params.id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'API Key not found' });
    }

    const updateData = {};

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
      const invalidScopes = scopes.filter(s => !VALID_SCOPES.includes(s));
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
router.patch('/:id/toggle', async (req, res) => {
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
router.delete('/:id', async (req, res) => {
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

/**
 * GET /api/api-keys/scopes/available
 * List all available scopes
 */
router.get('/scopes/available', (req, res) => {
  res.json({
    scopes: VALID_SCOPES,
    descriptions: {
      'export:read': 'Full read access to all export endpoints',
      'export:containers': 'Read Docker containers and their IPs',
      'export:services': 'Read Traefik services',
      'export:routes': 'Read Traefik routes',
      'export:networks': 'Read Docker networks'
    }
  });
});

export default router;
