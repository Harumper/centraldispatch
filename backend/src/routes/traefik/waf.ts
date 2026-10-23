// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import prisma from '../../config/database.js';
import { logAudit, AuditAction, AuditCategory } from '../../utils/audit.js';
import wafService from '../../services/wafService.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { observableInstance, operableInstance } from '../../middleware/scopeGuards.js';
import { wafImageTarget } from '../../services/waf/wafImage.js';
import { removeDispatcherWaf } from '../../services/waf/wafRemove.js';
import { setWafSuspended } from '../../services/waf/wafSuspend.js';
import { adminOnly } from '../../middleware/adminOnly.js';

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
    // Brique 4: the container follows its domains — removing it while domains still want it would leave them unfiltered.
    const wanting = await prisma.domain.findMany({ where: { traefikId: id, wafEnabled: true }, select: { name: true }, orderBy: { name: 'asc' } });
    if (wanting.length) return res.status(409).json({ error: `These domains have their WAF on: ${wanting.map((d) => d.name).join(', ')} — turn it off on them (the container goes with the last one)`, code: 'WAF_DOMAINS_ON', domains: wanting.map((d) => d.name) });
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

// WAF lot C — remove the WAF from a Dispatcher: every domain's WAF off, then the reconcile removes the container (the
// Master routed direct first). Admin only (it lifts the protection of every domain at once), in the account's scope.
router.post('/instances/:id/waf/remove', operableInstance, requirePermission('traefik:write'), adminOnly('remove a Dispatcher\'s WAF'), async (req, res) => {
  try {
    const r = await removeDispatcherWaf(req.params.id);
    if (!r.ok) return res.status(r.status).json(r.body);
    await logAudit({ action: AuditAction.DELETE, category: AuditCategory.TRAEFIK, resourceType: 'WAF', resourceId: req.params.id, message: `WAF removed — turned off on ${r.domains.length ? r.domains.join(', ') : 'no domain'} (${r.reconcile.action})`, userId: req.session?.user?.id });
    const body = { domains: r.domains, reconcile: r.reconcile, master: r.master };
    // The domains stay off; a removal that did not complete (Master routing not applied → the container is kept) is said, retryable.
    if (r.reconcile.error) return res.status(502).json({ ...body, error: r.reconcile.error, code: 'WAF_NOT_REMOVED' });
    res.json({ ok: true, ...body });
  } catch (error) {
    console.error('[WAF] Error removing WAF:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to remove the WAF' });
  }
});

// WAF lot A — suspend (every domain DetectionOnly: observes, never blocks) / reactivate (each domain's own mode), hot
// reloaded; container, routing and wafEnabled kept. Admin only, in the account's scope.
for (const [op, suspended] of [['suspend', true], ['resume', false]] as const) {
  router.post(`/instances/:id/waf/${op}`, operableInstance, requirePermission('traefik:write'), adminOnly(`${op} a Dispatcher's WAF`), async (req, res) => {
    try {
      const r = await setWafSuspended(req.params.id, suspended);
      if (!r.ok) return res.status(r.status).json(r.body);
      await logAudit({ action: AuditAction.UPDATE, category: AuditCategory.TRAEFIK, resourceType: 'WAF', resourceId: req.params.id, message: suspended ? 'WAF suspended — every domain DetectionOnly (observes, never blocks)' : 'WAF reactivated — each domain\'s own mode', userId: req.session?.user?.id });
      if (r.reconcile?.error || r.reconcile?.masterRoutingApplied === false) {
        return res.status(502).json({ suspended: r.suspended, reconcile: r.reconcile, error: r.reconcile.error ?? 'The WAF was recreated but the Master routing was not applied', code: 'WAF_NOT_APPLIED' });
      }
      res.json({ ok: true, suspended: r.suspended, reconcile: r.reconcile });
    } catch (error) {
      console.error(`[WAF] Error on WAF ${op}:`, error);
      res.status(500).json({ error: (error as Error).message || `Failed to ${op} the WAF` });
    }
  });
}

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

// Brique 4: the WAF is configured PER DOMAIN (PUT /domains/:id/waf) — the Dispatcher's flag is derived from its domains.
// Refused, never silently ignored (Track 1): an old client must learn where the setting went.
const perDomain = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(409).json({ error: 'The WAF is configured per domain now: open the domain and set its WAF (on/off, mode, level, exclusions)', code: 'WAF_PER_DOMAIN' });
router.patch('/instances/:id/waf/settings', operableInstance, requirePermission('traefik:write'), perDomain);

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

router.put('/instances/:id/waf/exclusions', operableInstance, requirePermission('traefik:write'), perDomain); // brique 4: exclusions per domain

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
