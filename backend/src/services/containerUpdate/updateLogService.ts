// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Update Log Service
// Handles update log retrieval and cleanup
// ===========================================

import type { ContainerUpdateLog } from '@prisma/client';
import prisma from '../../config/database.js';

/**
 * Get recent update logs
 */
async function getUpdateLogs(limit: number = 50): Promise<ContainerUpdateLog[]> {
  return prisma.containerUpdateLog.findMany({
    orderBy: { checkedAt: 'desc' },
    take: limit
  });
}

/**
 * Get pending updates (available but not applied)
 */
async function getPendingUpdates(): Promise<ContainerUpdateLog[]> {
  // Get the latest log for each instance where update is available
  const logs = await prisma.containerUpdateLog.findMany({
    where: {
      updateAvailable: true,
      updateApplied: false
    },
    orderBy: { checkedAt: 'desc' },
    distinct: ['instanceId']
  });

  return logs;
}

/**
 * Clear old update logs (keep last 30 days)
 */
async function cleanupOldLogs(): Promise<number> {
  const thirtyDaysAgo: Date = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const deleted = await prisma.containerUpdateLog.deleteMany({
    where: {
      checkedAt: {
        lt: thirtyDaysAgo
      }
    }
  });

  console.log(`[ContainerUpdate] Cleaned up ${deleted.count} old log entries`);
  return deleted.count;
}

export {
  getUpdateLogs,
  getPendingUpdates,
  cleanupOldLogs
};
