// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GET /traefik/instances/:id/metrics?service=…|router=a,b|entrypoint=…
 * Canvas interactive Lot 3 — flow metrics of one Traefik service / router(s) / entry point,
 * read directly from the container's /metrics (docker exec). Read-only, on demand; the panel
 * polls every 5 s and derives requests/s from consecutive cumulative readings.
 */
import { Router } from 'express';
import prisma from '../../config/database.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { parsePrometheusText, readTraefikMetrics, summarizeFlow, type FlowFilter } from '../../services/traefik/traefikMetrics.js';
import { observableInstance } from '../../middleware/scopeGuards.js';
import { readEdgeMetrics, EdgeMetricsError, type EdgeHop } from '../../services/traefik/edgeMetrics.js';

const router = Router();

router.get('/instances/:id/metrics', observableInstance, requirePermission('traefik:read'), async (req, res) => {
  try {
    const q = req.query as Record<string, string | undefined>;
    const filter: FlowFilter = {
      service: q.service?.trim() || undefined,
      routers: q.router ? q.router.split(',').map(s => s.trim()).filter(Boolean) : undefined,
      entrypoint: q.entrypoint?.trim() || undefined,
    };
    if (!filter.service && !filter.routers?.length && !filter.entrypoint) {
      return res.status(400).json({ error: 'One of service, router or entrypoint is required' });
    }
    const instance = await prisma.traefikInstance.findUnique({ where: { id: req.params.id }, select: { id: true, name: true, containerName: true, metricsPort: true } });
    if (!instance) return res.status(404).json({ error: 'Instance not found' });
    const base = { instance: { id: instance.id, name: instance.name }, sampledAt: new Date().toISOString() };
    if (!instance.metricsPort) return res.json({ ...base, available: false, reason: 'Metrics are not enabled on this instance (no metrics port)' });
    const read = await readTraefikMetrics(instance.containerName);
    if (read.text === null) return res.json({ ...base, available: false, reason: read.reason });
    res.json({ ...base, available: true, flow: summarizeFlow(parsePrometheusText(read.text), filter) });
  } catch (error) {
    console.error('[Metrics] Error reading Traefik metrics:', error);
    res.status(500).json({ error: 'Failed to read Traefik metrics' });
  }
});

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
