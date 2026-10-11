// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { operableInstance } from '../../middleware/scopeGuards.js';

const router = Router();

// Config preview — PURE (buildConfigs): nothing written, no version bump, no
// reload. It used to call generateConfig, so a VIEWER mutated the instance.
router.get('/instances/:id/config-preview', requirePermission('traefik:read'), async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      include: { config: true, entryPoints: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    const config = await traefikService.buildConfigs(id);

    // Generate docker-compose preview
    const path = await import('path');
    const configPath = path.join(traefikService.configBasePath, instance.containerName);
    const dockerCompose = await traefikService.generateDockerCompose(instance, configPath, config.credentials); // this build's own context (lot C2)

    // Return as YAML strings for display
    res.json({
      staticConfig: yaml.dump(config.staticConfig),
      dynamicConfig: yaml.dump(config.dynamicConfig),
      dockerCompose: yaml.dump(dockerCompose)
    });
  } catch (error) {
    console.error('Error generating config preview:', error);
    res.status(500).json({ error: 'Failed to generate config preview' });
  }
});

// Get all instances with pending changes
router.get('/pending-changes', async (req, res) => {
  try {
    const dirtyInstances = await prisma.traefikInstance.findMany({
      where: { configDirty: true },
      select: {
        id: true,
        name: true,
        role: true,
        status: true,
        configDirty: true,
        lastConfigAppliedAt: true,
        updatedAt: true
      }
    });
    res.json({
      count: dirtyInstances.length,
      instances: dirtyInstances
    });
  } catch (error) {
    console.error('Error fetching pending changes:', error);
    res.status(500).json({ error: 'Failed to fetch pending changes' });
  }
});

// Mark instance as dirty (config needs regeneration)
router.patch('/instances/:id/mark-dirty', operableInstance, requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;
    const instance = await prisma.traefikInstance.update({
      where: { id },
      data: { configDirty: true }
    });
    res.json(instance);
  } catch (error) {
    console.error('Error marking instance dirty:', error);
    res.status(500).json({ error: 'Failed to mark instance' });
  }
});

// Apply changes to a single instance (generate config + hot reload)
router.post('/instances/:id/apply', operableInstance, requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;

    // Generate config
    const config = await traefikService.generateConfig(id);

    // Mark as clean
    await prisma.traefikInstance.update({
      where: { id },
      data: {
        configDirty: false,
        lastConfigAppliedAt: new Date()
      }
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: id,
      message: 'Config applied',
      userId: req.session?.user?.id
    });

    res.json({ success: true, config });
  } catch (error) {
    console.error('Error applying config:', error);
    res.status(500).json({ error: 'Failed to apply config' });
  }
});

// Apply all pending changes (bulk operation)
router.post('/apply-all', requirePermission('traefik:write'), async (req, res) => {
  try {
    const dirtyInstances = await prisma.traefikInstance.findMany({
      where: { configDirty: true }
    });

    if (dirtyInstances.length === 0) {
      return res.json({ success: true, applied: 0, message: 'No pending changes' });
    }

    const outcomes = await Promise.all(
      dirtyInstances.map(async (instance) => {
        try {
          await traefikService.generateConfig(instance.id);

          await prisma.traefikInstance.update({
            where: { id: instance.id },
            data: {
              configDirty: false,
              lastConfigAppliedAt: new Date()
            }
          });

          return { id: instance.id, name: instance.name, success: true as const };
        } catch (err) {
          console.error(`Error applying config for ${instance.name}:`, err);
          return { id: instance.id, name: instance.name, success: false as const, error: (err as Error).message };
        }
      })
    );

    const results = outcomes.filter(o => o.success);
    const errors = outcomes.filter(o => !o.success);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'TraefikInstance',
      resourceId: 'all',
      message: `Bulk config apply: ${results.length} succeeded, ${errors.length} failed`,
      userId: req.session?.user?.id
    });

    res.json({
      success: errors.length === 0,
      applied: results.length,
      failed: errors.length,
      results,
      errors
    });
  } catch (error) {
    console.error('Error applying all configs:', error);
    res.status(500).json({ error: 'Failed to apply configs' });
  }
});

export default router;
