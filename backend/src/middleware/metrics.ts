// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Prometheus HTTP Metrics Middleware
 * Records request duration and count for all Express routes.
 */

import { Request, Response, NextFunction } from 'express';
import { httpRequestsTotal, httpRequestDuration } from '../services/metrics/registry.js';

/**
 * Express middleware that instruments HTTP requests.
 * Must be mounted BEFORE routes to capture all requests.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Skip /metrics endpoint to avoid recursion
  if (req.path === '/metrics') {
    next();
    return;
  }

  const start = process.hrtime.bigint();

  res.on('finish', () => {
    const durationNs = Number(process.hrtime.bigint() - start);
    const durationSec = durationNs / 1e9;

    // Use Express route pattern to avoid label cardinality explosion
    // e.g., /api/services/:id instead of /api/services/abc-123
    const route = req.route
      ? (req.baseUrl || '') + req.route.path
      : req.baseUrl || 'unmatched';

    const labels = {
      method: req.method,
      route,
      status_code: String(res.statusCode),
    };

    httpRequestsTotal.inc(labels);
    httpRequestDuration.observe(labels, durationSec);
  });

  next();
}
