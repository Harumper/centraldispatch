// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Prometheus Metrics Endpoint
 * GET /metrics — returns metrics in Prometheus text format.
 * Access gated by middleware/metricsAuth (bearer token or explicit public opt-in).
 */

import { Router } from 'express';
import { register } from '../services/metrics/registry.js';
import { collectBusinessMetrics } from '../services/metrics/businessCollector.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    // Refresh business metrics from database
    await collectBusinessMetrics();

    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    console.error('[Metrics] Failed to generate metrics:', error);
    res.status(500).end('Error generating metrics');
  }
});

export default router;
