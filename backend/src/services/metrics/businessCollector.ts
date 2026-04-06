/**
 * Business Metrics Collector
 * Queries Prisma to update gauge metrics on each Prometheus scrape.
 */

import prisma from '../../config/database.js';
import {
  entitiesTotal,
  instancesByStatus,
  servicesByStatus,
  configDirtyInstances,
} from './registry.js';

/**
 * Collect business metrics from database.
 * Called on each GET /metrics request (~every 15s).
 */
export async function collectBusinessMetrics(): Promise<void> {
  try {
    const [
      instanceCount,
      instanceStatuses,
      instanceRoles,
      dirtyCount,
      domainCount,
      serviceCount,
      serviceStatuses,
      routeCount,
      backendCount,
    ] = await Promise.all([
      prisma.traefikInstance.count(),
      prisma.traefikInstance.groupBy({ by: ['status'], _count: true }),
      prisma.traefikInstance.groupBy({ by: ['role'], _count: true }),
      prisma.traefikInstance.count({ where: { configDirty: true } }),
      prisma.domain.count(),
      prisma.service.count({ where: { archivedAt: null } }),
      prisma.service.groupBy({ by: ['status'], where: { archivedAt: null }, _count: true }),
      prisma.route.count(),
      prisma.serviceBackend.count(),
    ]);

    // Entity totals
    entitiesTotal.set({ entity: 'instances' }, instanceCount);
    entitiesTotal.set({ entity: 'domains' }, domainCount);
    entitiesTotal.set({ entity: 'services' }, serviceCount);
    entitiesTotal.set({ entity: 'routes' }, routeCount);
    entitiesTotal.set({ entity: 'backends' }, backendCount);

    // Instances by status — reset all then set
    instancesByStatus.reset();
    for (const row of instanceStatuses) {
      instancesByStatus.set({ status: row.status }, row._count);
    }

    // Config dirty
    configDirtyInstances.set(dirtyCount);

    // Services by status — reset all then set
    servicesByStatus.reset();
    for (const row of serviceStatuses) {
      servicesByStatus.set({ status: row.status }, row._count);
    }
  } catch (error) {
    console.error('[Metrics] Failed to collect business metrics:', error);
    // Don't throw — stale metrics are better than no /metrics response
  }
}
