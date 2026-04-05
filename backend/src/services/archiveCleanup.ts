/**
 * Archive Cleanup Service
 * Purges services that have been archived for more than 30 days.
 * Runs every 24 hours.
 */

import prisma from '../config/database.js';

const PURGE_AFTER_DAYS = 30;
const AUDIT_LOG_RETENTION_DAYS = 90;
const LOG_RETENTION_DAYS = 30;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

async function purgeOldLogs(): Promise<void> {
  const auditCutoff = new Date();
  auditCutoff.setDate(auditCutoff.getDate() - AUDIT_LOG_RETENTION_DAYS);

  const logCutoff = new Date();
  logCutoff.setDate(logCutoff.getDate() - LOG_RETENTION_DAYS);

  const [auditResult, notifResult, containerResult, errorResult] = await Promise.all([
    prisma.auditLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } }),
    prisma.notificationLog.deleteMany({ where: { createdAt: { lt: logCutoff } } }),
    prisma.containerUpdateLog.deleteMany({ where: { checkedAt: { lt: logCutoff } } }),
    prisma.criticalErrorLog.deleteMany({ where: { occurredAt: { lt: logCutoff } } }),
  ]);

  const total = auditResult.count + notifResult.count + containerResult.count + errorResult.count;
  if (total > 0) {
    console.log(
      `[ArchiveCleanup] Purged logs: ${auditResult.count} audit (>${AUDIT_LOG_RETENTION_DAYS}d), ` +
      `${notifResult.count} notification, ${containerResult.count} container update, ` +
      `${errorResult.count} critical error (>${LOG_RETENTION_DAYS}d)`
    );
  }
}

async function purgeArchivedServices(): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - PURGE_AFTER_DAYS);

  const expired = await prisma.service.findMany({
    where: { archivedAt: { not: null, lt: cutoff } },
    select: { id: true, name: true }
  });

  if (expired.length === 0) return 0;

  for (const service of expired) {
    await prisma.$transaction([
      prisma.serviceBackend.deleteMany({ where: { serviceId: service.id } }),
      prisma.service.delete({ where: { id: service.id } })
    ]);
    console.log(`[ArchiveCleanup] Purged service "${service.name}" (archived > ${PURGE_AFTER_DAYS} days)`);
  }

  return expired.length;
}

async function runAllCleanups(): Promise<void> {
  const count = await purgeArchivedServices();
  if (count > 0) console.log(`[ArchiveCleanup] Purged ${count} expired services`);
  await purgeOldLogs();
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

  console.log(`[ArchiveCleanup] Started — purging archived services (>${PURGE_AFTER_DAYS}d) and old logs every 24h`);
}
