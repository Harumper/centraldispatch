// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Notification Events & Logs Routes
// Endpoints for events, logs, and statistics
// ===========================================

import { Router } from 'express';
import { Prisma, NotificationEvent } from '@prisma/client';
import prisma from '../../config/database.js';
import { getAvailableEvents } from '../../services/notificationService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

// ===========================================
// Events & Logs
// ===========================================

/**
 * GET /api/notifications/events
 * Get list of available notification events
 */
router.get('/events', (req, res) => {
  res.json(getAvailableEvents());
});

/**
 * GET /api/notifications/logs
 * Get notification logs
 */
router.get('/logs', async (req, res) => {
  try {
    const { channelId, event, success } = req.query;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit)) || 100, 1), 1000);
    const offset = Math.max(parseInt(String(req.query.offset)) || 0, 0);

    const where: Prisma.NotificationLogWhereInput = {};

    if (channelId) {
      where.channelId = String(channelId);
    }

    if (event) {
      where.event = String(event) as NotificationEvent;
    }

    if (success !== undefined) {
      where.success = success === 'true';
    }

    const [logs, total] = await Promise.all([
      prisma.notificationLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          channel: {
            select: {
              id: true,
              name: true,
              type: true
            }
          }
        }
      }),
      prisma.notificationLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit,
      offset
    });
  } catch (error) {
    console.error('[Notifications] Error getting logs:', error);
    res.status(500).json({ error: 'Failed to get logs' });
  }
});

/**
 * DELETE /api/notifications/logs
 * Clear old notification logs
 */
router.delete('/logs', requirePermission('notifications:write'), async (req, res) => {
  try {
    const { olderThanDays = 30 } = req.query;

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(String(olderThanDays)));

    const deleted = await prisma.notificationLog.deleteMany({
      where: {
        createdAt: {
          lt: cutoffDate
        }
      }
    });

    res.json({
      message: `Deleted ${deleted.count} log entries older than ${olderThanDays} days`
    });
  } catch (error) {
    console.error('[Notifications] Error clearing logs:', error);
    res.status(500).json({ error: 'Failed to clear logs' });
  }
});

/**
 * GET /api/notifications/stats
 * Get notification statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const [
      totalChannels,
      enabledChannels,
      totalLogs,
      successfulLogs,
      failedLogs,
      recentLogs
    ] = await Promise.all([
      prisma.notificationChannel.count(),
      prisma.notificationChannel.count({ where: { enabled: true } }),
      prisma.notificationLog.count(),
      prisma.notificationLog.count({ where: { success: true } }),
      prisma.notificationLog.count({ where: { success: false } }),
      prisma.notificationLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          channel: {
            select: { name: true, type: true }
          }
        }
      })
    ]);

    // Get channel breakdown
    const channelsByType = await prisma.notificationChannel.groupBy({
      by: ['type'],
      _count: { type: true }
    });

    res.json({
      channels: {
        total: totalChannels,
        enabled: enabledChannels,
        byType: channelsByType.reduce((acc: Record<string, number>, item) => {
          acc[item.type] = item._count.type;
          return acc;
        }, {} as Record<string, number>)
      },
      logs: {
        total: totalLogs,
        successful: successfulLogs,
        failed: failedLogs,
        successRate: totalLogs > 0 ? ((successfulLogs / totalLogs) * 100).toFixed(1) : 0
      },
      recentActivity: recentLogs
    });
  } catch (error) {
    console.error('[Notifications] Error getting stats:', error);
    res.status(500).json({ error: 'Failed to get stats' });
  }
});

export default router;
