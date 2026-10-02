// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import middlewareService from '../services/middlewareService.js';
import { logAudit, AuditAction, AuditCategory } from '../utils/audit.js';
import { requirePermission } from '../middleware/roleAuth.js';
import { validateBody } from '../middleware/validateBody.js';
import { CreateMiddlewarePresetSchema, UpdateMiddlewarePresetSchema } from '../schemas/middleware.js';
import { dependencyConflict } from '../utils/deletionGuard.js';

const router = Router();

// Get all middleware presets
router.get('/presets', async (req, res) => {
  try {
    const presets = await middlewareService.getAllPresets();
    res.json(presets);
  } catch (error) {
    console.error('Error fetching presets:', error);
    res.status(500).json({ error: 'Failed to fetch presets' });
  }
});

// Get single preset by name
router.get('/presets/:name', async (req, res) => {
  try {
    const preset = await middlewareService.getPreset(req.params.name);
    if (!preset) {
      return res.status(404).json({ error: 'Preset not found' });
    }
    res.json(preset);
  } catch (error) {
    console.error('Error fetching preset:', error);
    res.status(500).json({ error: 'Failed to fetch preset' });
  }
});

// Create custom preset
router.post('/presets', requirePermission('middlewares:write'), validateBody(CreateMiddlewarePresetSchema), async (req, res) => {
  try {
    const { name, description, config } = req.body;

    if (!name || !config) {
      return res.status(400).json({ error: 'Name and config are required' });
    }

    const preset = await middlewareService.createPreset({
      name,
      description,
      config
    });

    await logAudit({
      action: AuditAction.CREATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'MiddlewarePreset',
      resourceId: preset.id,
      resourceName: preset.name,
      newState: preset,
      userId: req.session?.user?.id
    });

    res.status(201).json(preset);
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') {
      return res.status(400).json({ error: 'Preset name already exists' });
    }
    console.error('Error creating preset:', error);
    res.status(500).json({ error: 'Failed to create preset' });
  }
});

// Update custom preset
router.put('/presets/:name', requirePermission('middlewares:write'), validateBody(UpdateMiddlewarePresetSchema), async (req, res) => {
  try {
    const { description, config } = req.body;

    const preset = await middlewareService.updatePreset(req.params.name, {
      description,
      config
    });

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.SYSTEM,
      resourceType: 'MiddlewarePreset',
      resourceId: preset.id,
      resourceName: preset.name,
      newState: preset,
      userId: req.session?.user?.id
    });

    res.json(preset);
  } catch (error) {
    if ((error as Error).message === 'Cannot modify system presets') {
      return res.status(403).json({ error: (error as Error).message });
    }
    if ((error as Error).message === 'Preset not found') {
      return res.status(404).json({ error: (error as Error).message });
    }
    console.error('Error updating preset:', error);
    res.status(500).json({ error: 'Failed to update preset' });
  }
});

// Delete custom preset
router.delete('/presets/:name', requirePermission('middlewares:delete'), async (req, res) => {
  try {
    await middlewareService.deletePreset(req.params.name);

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.SYSTEM,
      resourceType: 'MiddlewarePreset',
      resourceId: req.params.name,
      resourceName: req.params.name,
      userId: req.session?.user?.id
    });

    res.json({ success: true });
  } catch (error) {
    if ((error as Error).message === 'Cannot delete system presets') {
      return res.status(403).json({ error: (error as Error).message });
    }
    if ((error as Error).message === 'Preset not found') {
      return res.status(404).json({ error: (error as Error).message });
    }
    if ((error as { code?: string }).code === 'PRESET_IN_USE') {
      const routes = (error as { routes: Array<{ id: string; name: string }> }).routes;
      return dependencyConflict(res, `preset "${req.params.name}"`, [{ kind: 'routes', count: routes.length, items: routes, hint: 'Remove the preset from these routes first.' }]);
    }
    console.error('Error deleting preset:', error);
    res.status(500).json({ error: 'Failed to delete preset' });
  }
});

// Seed system presets (admin only)
router.post('/presets/seed', requirePermission('middlewares:write'), async (req, res) => {
  try {
    await middlewareService.seedPresets();
    res.json({ success: true, message: 'Presets seeded' });
  } catch (error) {
    console.error('Error seeding presets:', error);
    res.status(500).json({ error: 'Failed to seed presets' });
  }
});

export default router;
