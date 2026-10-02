// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Prometheus http_sd endpoint — GET /prometheus-sd
 * Returns the Traefik scrape targets in Prometheus http_sd JSON format.
 * Access gated by middleware/metricsAuth, like /metrics.
 */
import { Router } from 'express';
import { buildSdTargets } from '../services/prometheusSdService.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    res.json(await buildSdTargets());
  } catch (error) {
    console.error('[PrometheusSD] Failed to build targets:', error);
    res.status(500).json({ error: 'Failed to build SD targets' });
  }
});

export default router;
