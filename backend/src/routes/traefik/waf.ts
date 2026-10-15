// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import traefikService from '../../services/traefikService.js';
import wafService from '../../services/wafService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { UpdateWafSettingsSchema, UpdateWafExclusionsSchema } from '../../schemas/traefikEntryPoint.js';
import { observableInstance, operableInstance } from '../../middleware/scopeGuards.js';
import { wafImageTarget } from '../../services/waf/wafImage.js';
import { wafEnableRefusal } from '../../services/traefik/dispatcherTls/consistencyGuards.js';

const router = Router();

// Get WAF status for a dispatcher
router.get('/instances/:id/waf/status', observableInstance, async (req, res) => {
  try {
    const { id } = req.params;
    const status = await wafService.getStatus(id);
    res.json(status);
  } catch (error) {
    console.error('Error getting WAF status:', error);
    res.status(500).json({ error: 'Failed to get WAF status' });
  }
});

// Deploy WAF container for a dispatcher
router.post('/instances/:id/waf/deploy', operableInstance, requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, wafEnabled: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF can only be deployed on DISPATCHER instances' });
    }

    if (!instance.wafEnabled) {
      return res.status(400).json({ error: 'WAF is not enabled on this instance. Enable it first.' });
    }

    // deploy() also flips the Master route through the WAF (awaited) —
    // masterRoutingApplied tells us whether traffic actually goes through it.
    const result = await wafService.deploy(id);

    await logAudit({
      action: AuditAction.DEPLOY,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: result.containerName,
      message: result.masterRoutingApplied
        ? 'WAF container deployed'
        : 'WAF container deployed BUT master routing not applied (traffic bypasses WAF)',
      userId: req.session?.user?.id
    });

    if (!result.masterRoutingApplied) {
      return res.status(502).json({
        ...result,
        error: `WAF deployed but master routing failed — traffic still bypasses the WAF: ${result.masterRoutingError}`,
        code: 'MASTER_ROUTING_NOT_APPLIED'
      });
    }

    res.json(result);
  } catch (error) {
    console.error('Error deploying WAF:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to deploy WAF' });
  }
});

// Undeploy WAF container
router.post('/instances/:id/waf/undeploy', operableInstance, requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;
    // undeploy() flips the Master back to direct routing BEFORE removing the
    // container (throws and leaves the WAF in place if the flip fails).
    const result = await wafService.undeploy(id);

    await logAudit({
      action: AuditAction.DELETE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      message: 'WAF container undeployed',
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error undeploying WAF:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to undeploy WAF' });
  }
});

// Get WAF logs
router.get('/instances/:id/waf/logs', observableInstance, async (req, res) => {
  try {
    const { id } = req.params;
    const { lines = '100' } = req.query;
    const result = await wafService.getLogs(id, parseInt(String(lines)));
    res.json(result);
  } catch (error) {
    console.error('Error getting WAF logs:', error);
    res.status(500).json({ error: 'Failed to get WAF logs' });
  }
});

// Update WAF settings
router.patch('/instances/:id/waf/settings', operableInstance, requirePermission('traefik:write'), validateBody(UpdateWafSettingsSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { wafEnabled, wafMode, wafLevel } = req.body;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF settings can only be modified on DISPATCHER instances' });
    }
    const wafConflict = wafEnabled === true ? await wafEnableRefusal(id) : null; // Track 1 lot 2
    if (wafConflict) return res.status(409).json(wafConflict);

    const updated = await prisma.traefikInstance.update({
      where: { id },
      data: {
        wafEnabled: wafEnabled !== undefined ? wafEnabled : undefined,
        wafMode: wafMode || undefined,
        wafLevel: wafLevel || undefined
      },
      select: {
        id: true,
        wafEnabled: true,
        wafMode: true,
        wafLevel: true,
        wafContainerName: true
      }
    });

    // If WAF is enabled and container exists, redeploy with new settings
    // (deploy() also re-applies the Master routing, awaited).
    if (updated.wafEnabled && updated.wafContainerName) {
      await wafService.deploy(id);
    } else {
      // Toggling wafEnabled changes the Master routing condition even without a
      // redeploy — re-apply the parent, AWAITED (a silent failure here would
      // leave traffic routed through/around the WAF contrary to the setting).
      const dispatcher = await prisma.traefikInstance.findUnique({
        where: { id },
        select: { parentId: true }
      });
      if (dispatcher?.parentId) {
        const applyRes = await traefikService.autoApplyConfig(dispatcher.parentId);
        if (!applyRes.applied) {
          console.error('[WAF Settings] Master re-apply failed:', applyRes.error || applyRes.reason);
        }
      }
    }

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      message: `WAF settings updated: enabled=${updated.wafEnabled}, mode=${updated.wafMode}, level=${updated.wafLevel}`,
      userId: req.session?.user?.id
    });

    res.json(updated);
  } catch (error) {
    console.error('Error updating WAF settings:', error);
    res.status(500).json({ error: 'Failed to update WAF settings' });
  }
});

// Redeploy = RECREATE the WAF container (settings, routes, or an image update onto the pinned digest)
router.post('/instances/:id/waf/redeploy', operableInstance, requirePermission('traefik:write'), async (req, res) => {
  try {
    const { id } = req.params;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, wafEnabled: true, wafContainerName: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF can only be redeployed on DISPATCHER instances' });
    }

    if (!instance.wafEnabled) {
      return res.status(400).json({ error: 'WAF is not enabled on this instance' });
    }

    if (!instance.wafContainerName) {
      return res.status(400).json({ error: 'WAF container not deployed. Deploy it first.' });
    }

    const result = await wafService.redeploy(id);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: instance.wafContainerName,
      message: `WAF container recreated (image ${wafImageTarget().ref})`,
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error redeploying WAF:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to redeploy WAF' });
  }
});

// Get WAF exclusions for a dispatcher
router.get('/instances/:id/waf/exclusions', observableInstance, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await wafService.getExclusions(id);
    res.json(result);
  } catch (error) {
    console.error('Error getting WAF exclusions:', error);
    res.status(500).json({ error: 'Failed to get WAF exclusions' });
  }
});

// Update WAF exclusions
router.put('/instances/:id/waf/exclusions', operableInstance, requirePermission('traefik:write'), validateBody(UpdateWafExclusionsSchema), async (req, res) => {
  try {
    const { id } = req.params;
    const { exclusions } = req.body;

    const instance = await prisma.traefikInstance.findUnique({
      where: { id },
      select: { role: true, name: true }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    if (instance.role !== 'DISPATCHER') {
      return res.status(400).json({ error: 'WAF exclusions can only be set on DISPATCHER instances' });
    }

    const result = await wafService.updateExclusions(id, exclusions);

    await logAudit({
      action: AuditAction.UPDATE,
      category: AuditCategory.TRAEFIK,
      resourceType: 'WAF',
      resourceId: id,
      resourceName: instance.name,
      message: `WAF exclusions updated: ${exclusions.length} rule(s)`,
      userId: req.session?.user?.id
    });

    res.json(result);
  } catch (error) {
    console.error('Error updating WAF exclusions:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to update WAF exclusions' });
  }
});

// Get WAF exclusion presets
router.get('/waf/exclusion-presets', async (req, res) => {
  try {
    const presets = wafService.getExclusionPresets();
    res.json(presets);
  } catch (error) {
    console.error('Error getting WAF exclusion presets:', error);
    res.status(500).json({ error: 'Failed to get exclusion presets' });
  }
});

export default router;
