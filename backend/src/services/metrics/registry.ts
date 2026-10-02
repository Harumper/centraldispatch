// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Prometheus Metrics Registry
 * All metric definitions for CentralDispatch.
 * Uses a custom registry to avoid conflicts with third-party libraries.
 */

import client from 'prom-client';

export const register = new client.Registry();

// Default Node.js metrics (CPU, memory, event loop, GC)
client.collectDefaultMetrics({
  register,
  prefix: 'centraldispatch_',
});

// ========================================
// HTTP Request Metrics (populated by middleware)
// ========================================

export const httpRequestsTotal = new client.Counter({
  name: 'centraldispatch_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [register],
});

export const httpRequestDuration = new client.Histogram({
  name: 'centraldispatch_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [register],
});

// ========================================
// Entity Gauges (populated by businessCollector)
// ========================================

export const entitiesTotal = new client.Gauge({
  name: 'centraldispatch_entities_total',
  help: 'Total count of entities',
  labelNames: ['entity'] as const,
  registers: [register],
});

export const instancesByStatus = new client.Gauge({
  name: 'centraldispatch_instances_by_status',
  help: 'Traefik instances by status',
  labelNames: ['status'] as const,
  registers: [register],
});

export const servicesByStatus = new client.Gauge({
  name: 'centraldispatch_services_by_status',
  help: 'Services by health status',
  labelNames: ['status'] as const,
  registers: [register],
});

export const configDirtyInstances = new client.Gauge({
  name: 'centraldispatch_config_dirty_instances',
  help: 'Number of instances with pending config changes',
  registers: [register],
});

// ========================================
// Health Check Scheduler Metrics
// ========================================

export const healthcheckRunsTotal = new client.Counter({
  name: 'centraldispatch_healthcheck_runs_total',
  help: 'Total health check scheduler runs',
  registers: [register],
});

export const healthcheckChecksTotal = new client.Counter({
  name: 'centraldispatch_healthcheck_checks_total',
  help: 'Individual health checks performed',
  labelNames: ['result'] as const,
  registers: [register],
});

export const healthcheckDuration = new client.Histogram({
  name: 'centraldispatch_healthcheck_duration_seconds',
  help: 'Duration of a full health check scheduler run',
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
  registers: [register],
});

export const healthcheckTransitions = new client.Counter({
  name: 'centraldispatch_healthcheck_transitions_total',
  help: 'Service health status transitions',
  labelNames: ['from', 'to'] as const,
  registers: [register],
});

// ========================================
// Config Apply Metrics
// ========================================

export const configAppliesTotal = new client.Counter({
  name: 'centraldispatch_config_applies_total',
  help: 'Config apply operations',
  labelNames: ['result'] as const,
  registers: [register],
});

export const configApplyDuration = new client.Histogram({
  name: 'centraldispatch_config_apply_duration_seconds',
  help: 'Duration of config apply operations',
  buckets: [0.1, 0.5, 1, 2, 5, 10],
  registers: [register],
});

// ========================================
// Cleanup Metrics
// ========================================

export const cleanupPurgedTotal = new client.Counter({
  name: 'centraldispatch_cleanup_purged_total',
  help: 'Records purged by cleanup',
  labelNames: ['type'] as const,
  registers: [register],
});

export const cleanupRunsTotal = new client.Counter({
  name: 'centraldispatch_cleanup_runs_total',
  help: 'Total cleanup runs',
  registers: [register],
});
