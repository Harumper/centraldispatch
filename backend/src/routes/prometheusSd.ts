/**
 * Prometheus http_sd endpoint — GET /prometheus-sd
 * Returns the Traefik scrape targets in Prometheus http_sd JSON format.
 * No authentication (Prometheus scraper can't send sessions), like /metrics.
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
