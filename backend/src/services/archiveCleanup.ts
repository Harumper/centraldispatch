// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Archive Cleanup Service
 * Purges archived services and old logs. Runs every 24 hours.
 * A2: the retention periods come from AppSettings (auditLogRetentionDays,
 * notifLogRetentionDays — also applied to container-update and error logs —,
 * archivedServicePurgeDays); the former hard-coded values remain the defaults.
 */

import prisma from '../config/database.js';
import { cleanupPurgedTotal, cleanupRunsTotal } from './metrics/registry.js';
import { cleanupOrphanEphemeralBackends } from '../routes/services/backendHelpers.js';
import { getSettings } from './appSettingsService.js';

const DEFAULT_PURGE_AFTER_DAYS = 30;
const DEFAULT_AUDIT_LOG_RETENTION_DAYS = 90;
const DEFAULT_LOG_RETENTION_DAYS = 30;

interface Retention { purgeAfterDays: number; auditDays: number; logDays: number }
async function retention(): Promise<Retention> {
  const s = await getSettings();
  const pos = (v: unknown, dflt: number) => (typeof v === 'number' && v > 0 ? v : dflt);
  return {
    purgeAfterDays: pos(s.archivedServicePurgeDays, DEFAULT_PURGE_AFTER_DAYS),
    auditDays: pos(s.auditLogRetentionDays, DEFAULT_AUDIT_LOG_RETENTION_DAYS),
    logDays: pos(s.notifLogRetentionDays, DEFAULT_LOG_RETENTION_DAYS),
  };
}
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function purgeOldLogs({ auditDays, logDays }: Retention): Promise<void> {
  const auditCutoff = new Date();
  auditCutoff.setDate(auditCutoff.getDate() - auditDays);

  const logCutoff = new Date();
  logCutoff.setDate(logCutoff.getDate() - logDays);

  const [auditResult, notifResult, containerResult, errorResult] = await Promise.all([
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } }),
    prisma.notificationLog.deleteMany({ where: { createdAt: { lt: logCutoff } } }),
    prisma.containerUpdateLog.deleteMany({ where: { checkedAt: { lt: logCutoff } } }),
    prisma.criticalErrorLog.deleteMany({ where: { occurredAt: { lt: logCutoff } } }),
  ]);

  // Update Prometheus metrics
  if (auditResult.count > 0) cleanupPurgedTotal.inc({ type: 'audit_logs' }, auditResult.count);
  if (notifResult.count > 0) cleanupPurgedTotal.inc({ type: 'notification_logs' }, notifResult.count);
  if (containerResult.count > 0) cleanupPurgedTotal.inc({ type: 'container_update_logs' }, containerResult.count);
  if (errorResult.count > 0) cleanupPurgedTotal.inc({ type: 'error_logs' }, errorResult.count);

  const total = auditResult.count + notifResult.count + containerResult.count + errorResult.count;
  if (total > 0) {
    console.log(
      `[ArchiveCleanup] Purged logs: ${auditResult.count} audit (>${auditDays}d), ` +
      `${notifResult.count} notification, ${containerResult.count} container update, ` +
      `${errorResult.count} critical error (>${logDays}d)`
    );
  }
}

async function purgeArchivedServices({ purgeAfterDays }: Retention): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - purgeAfterDays);

  const expired = await prisma.service.findMany({
    where: { archivedAt: { not: null, lt: cutoff } },
    select: { id: true, name: true }
  });

  if (expired.length === 0) return 0;

  for (const service of expired) {
    // Route.serviceId and ServiceBackend.serviceId are ON DELETE CASCADE: the
    // archived service's (silenced) routes go with it — no orphan left behind.
    await prisma.service.delete({ where: { id: service.id } });
    console.log(`[ArchiveCleanup] Purged service "${service.name}" (archived > ${purgeAfterDays} days)`);
  }

  // Drop ephemeral backends left orphaned by the purged services.
  await cleanupOrphanEphemeralBackends();

  return expired.length;
}

/** One full cleanup pass (exported for tests). */
export async function runAllCleanups(): Promise<Retention> {
  cleanupRunsTotal.inc();
  const r = await retention();
  const count = await purgeArchivedServices(r);
  if (count > 0) {
    cleanupPurgedTotal.inc({ type: 'services' }, count);
    console.log(`[ArchiveCleanup] Purged ${count} expired services`);
  }
  await purgeOldLogs(r);
  return r;
}

export function startArchiveCleanup(): void {
  // Run once at startup
  runAllCleanups()
    .catch(err => console.error('[ArchiveCleanup] Startup purge failed:', err));

  // Then every 24 hours
  setInterval(() => {
    runAllCleanups()
      .catch(err => console.error('[ArchiveCleanup] Purge failed:', err));
  }, CLEANUP_INTERVAL_MS);

  console.log('[ArchiveCleanup] Started — purging archived services and old logs every 24h (retention from Settings)');
}
