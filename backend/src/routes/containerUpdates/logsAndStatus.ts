// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Container Update Routes — Logs & Status
// Logs, history, status, and schedule endpoints
// ===========================================

import { Router } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import {
  getUpdateConfig,
  getPendingUpdates,
  cleanupOldLogs
} from '../../services/containerUpdateService.js';
import { requirePermission } from '../../middleware/roleAuth.js';

const router = Router();

// ===========================================
// Logs & History
// ===========================================

/**
 * GET /api/container-updates/logs
 * Get update check logs
 */
router.get('/logs', requirePermission('containers:read'), async (req, res) => {
  try {
    const { instanceId } = req.query;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit)) || 50, 1), 1000);
    const offset = Math.max(parseInt(String(req.query.offset)) || 0, 0);

    const where: Prisma.ContainerUpdateLogWhereInput = {};
    if (instanceId) {
      where.instanceId = String(instanceId);
    }

    const [logs, total] = await Promise.all([
      prisma.containerUpdateLog.findMany({
        where,
        orderBy: { checkedAt: 'desc' },
        take: limit,
        skip: offset
      }),
      prisma.containerUpdateLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit,
      offset
    });
  } catch (error) {
    console.error('[ContainerUpdates] Error getting logs:', error);
    res.status(500).json({ error: 'Failed to get logs' });
  }
});

/**
 * GET /api/container-updates/pending
 * Get pending updates (available but not applied)
 */
router.get('/pending', requirePermission('containers:read'), async (req, res) => {
  try {
    const pending = await getPendingUpdates();
    res.json(pending);
  } catch (error) {
    console.error('[ContainerUpdates] Error getting pending updates:', error);
    res.status(500).json({ error: 'Failed to get pending updates' });
  }
});

/**
 * DELETE /api/container-updates/logs
 * Clean up old logs
 */
router.delete('/logs', requirePermission('containers:update'), async (req, res) => {
  try {
    const count = await cleanupOldLogs();
    res.json({ message: `Cleaned up ${count} old log entries` });
  } catch (error) {
    console.error('[ContainerUpdates] Error cleaning logs:', error);
    res.status(500).json({ error: 'Failed to clean up logs' });
  }
});

// ===========================================
// Status & Stats
// ===========================================

/**
 * GET /api/container-updates/status
 * Get overall update status
 */
router.get('/status', requirePermission('containers:read'), async (req, res) => {
  try {
    const config = await getUpdateConfig();
    const pendingUpdates = await getPendingUpdates();

    // Get instances info
    const instances = await prisma.traefikInstance.findMany({
      select: {
        id: true,
        name: true,
        status: true,
        autoUpdate: true
      }
    });

    // Get recent activity
    const recentLogs = await prisma.containerUpdateLog.findMany({
      orderBy: { checkedAt: 'desc' },
      take: 5
    });

    res.json({
      config: {
        enabled: config.enabled,
        autoUpdate: config.autoUpdate,
        checkSchedule: config.checkSchedule,
        lastCheckAt: config.lastCheckAt,
        lastUpdateAt: config.lastUpdateAt
      },
      instances: {
        total: instances.length,
        running: instances.filter(i => i.status === 'RUNNING').length,
        optIn: instances.filter(i => i.autoUpdate).length
      },
      pendingUpdates: pendingUpdates.length,
      pendingInstances: pendingUpdates.map(p => ({
        instanceId: p.instanceId,
        instanceName: p.instanceName,
        checkedAt: p.checkedAt
      })),
      recentActivity: recentLogs
    });
  } catch (error) {
    console.error('[ContainerUpdates] Error getting status:', error);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

/**
 * GET /api/container-updates/schedules
 * Get common schedule presets
 */
router.get('/schedules', (req, res) => {
  res.json([
    { label: 'Every hour', value: '0 * * * *' },
    { label: 'Every 6 hours', value: '0 */6 * * *' },
    { label: 'Every 12 hours', value: '0 */12 * * *' },
    { label: 'Daily at midnight', value: '0 0 * * *' },
    { label: 'Daily at 3 AM', value: '0 3 * * *' },
    { label: 'Weekly on Sunday at 3 AM', value: '0 3 * * 0' },
    { label: 'Monthly on the 1st at 3 AM', value: '0 3 1 * *' }
  ]);
});


export default router;
