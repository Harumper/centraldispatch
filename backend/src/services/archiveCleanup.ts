/**
 * Archive Cleanup Service
 * Purges services that have been archived for more than 30 days.
 * Runs every 24 hours.
 */

import prisma from '../config/database.js';

const PURGE_AFTER_DAYS = 30;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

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

export function startArchiveCleanup(): void {
  // Run once at startup
  purgeArchivedServices()
    .then(count => { if (count > 0) console.log(`[ArchiveCleanup] Purged ${count} expired services`); })
    .catch(err => console.error('[ArchiveCleanup] Startup purge failed:', err));

  // Then every 24 hours
  setInterval(() => {
    purgeArchivedServices()
      .then(count => { if (count > 0) console.log(`[ArchiveCleanup] Purged ${count} expired services`); })
      .catch(err => console.error('[ArchiveCleanup] Purge failed:', err));
  }, CLEANUP_INTERVAL_MS);

  console.log(`[ArchiveCleanup] Started — purging services archived > ${PURGE_AFTER_DAYS} days every 24h`);
}
