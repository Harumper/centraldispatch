// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** GET /api/traefik/instances/:id/edge-metrics — mounted by the delegation module under the core /api/traefik prefix. */
import { Router } from 'express';
import { requirePermission } from '../../middleware/roleAuth.js';
import { observableInstance } from '../../middleware/scopeGuards.js';
import { readEdgeMetrics, EdgeMetricsError, type EdgeHop } from './edgeMetrics.js';

const router = Router();

// Delegation D4: the Master's hops FOR this dispatcher (its dispatcher service, its domains' routers),
// isolated server-side — `:id` is the dispatcher (observableInstance), the Master is never named.
router.get('/instances/:id/edge-metrics', observableInstance, requirePermission('traefik:read'), async (req, res) => {
  try {
    const hop = String(req.query.hop ?? '');
    if (hop !== 'dispatcher' && hop !== 'domain') return res.status(400).json({ error: 'hop must be dispatcher or domain' });
    const domainId = req.query.domainId ? String(req.query.domainId) : undefined;
    res.json(await readEdgeMetrics(req.params.id, hop as EdgeHop, domainId));
  } catch (error) {
    if (error instanceof EdgeMetricsError) return res.status(error.status).json({ error: error.message });
    console.error('[Metrics] Error reading edge metrics:', (error as Error).message);
    res.status(500).json({ error: 'Failed to read edge metrics' });
  }
});

export default router;
