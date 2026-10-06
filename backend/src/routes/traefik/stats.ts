// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /traefik/instances/:id/stats[?target=traefik|waf]
 * Canvas interactive Lot 2 — live Docker stats of the instance's Traefik container, or of
 * its WAF container (`target=waf`). Read-only, on demand (the canvas panel polls it every
 * 5 s while open). A stopped / missing container answers 200 with `available: false`.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { collectContainerStats } from '../../services/traefik/containerStats.js';
import { observableInstance } from '../../middleware/scopeGuards.js';

const router = Router();

router.get('/instances/:id/stats', observableInstance, requirePermission('traefik:read'), async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.id },
      select: { id: true, name: true, role: true, containerName: true, wafEnabled: true, wafContainerName: true },
    });
    if (!instance) return res.status(404).json({ error: 'Instance not found' });
    const target = req.query.target === 'waf' ? 'waf' : 'traefik';
    if (target === 'waf' && !instance.wafContainerName) {
      return res.json({ target, instance: { id: instance.id, name: instance.name, role: instance.role }, found: false, available: false, reason: 'No WAF container for this instance' });
    }
    const name = target === 'waf' ? instance.wafContainerName! : instance.containerName;
    const result = await collectContainerStats(name);
    res.json({ target, instance: { id: instance.id, name: instance.name, role: instance.role }, ...result });
  } catch (error) {
    console.error('[Stats] Error collecting container stats:', error);
    res.status(500).json({ error: 'Failed to collect container stats' });
  }
});

export default router;
