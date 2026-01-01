// ===========================================
// Container Update Routes
// API endpoints for managing container auto-updates
// ===========================================

import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  getUpdateConfig,
  updateConfig,
  checkAllUpdates,
  updateInstance,
  getUpdateLogs,
  getPendingUpdates,
  cleanupOldLogs,
  checkContainerUpdate
} from '../services/containerUpdateService.js';
import Docker from 'dockerode';

const router = Router();
const prisma = new PrismaClient();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// ===========================================
// Configuration
// ===========================================

/**
 * GET /api/container-updates/config
 * Get the current update configuration
 */
router.get('/config', async (req, res) => {
  try {
    const config = await getUpdateConfig();
    res.json(config);
  } catch (error) {
    console.error('[ContainerUpdates] Error getting config:', error);
    res.status(500).json({ error: 'Failed to get configuration' });
  }
});

/**
 * PATCH /api/container-updates/config
 * Update the configuration
 */
router.patch('/config', async (req, res) => {
  try {
    const {
      enabled,
      checkSchedule,
      autoUpdate,
      maintenanceWindowEnabled,
      maintenanceWindowStart,
      maintenanceWindowEnd,
      excludeInstances,
      notifyOnAvailable,
      notifyOnUpdate,
      notifyOnFailure
    } = req.body;

    // Validate cron expression if provided
    if (checkSchedule) {
      const cronRegex = /^(\*|([0-9]|1[0-9]|2[0-9]|3[0-9]|4[0-9]|5[0-9])|\*\/([0-9]|1[0-9]|2[0-9]|3[0-9]|4[0-9]|5[0-9])) (\*|([0-9]|1[0-9]|2[0-3])|\*\/([0-9]|1[0-9]|2[0-3])) (\*|([1-9]|1[0-9]|2[0-9]|3[0-1])|\*\/([1-9]|1[0-9]|2[0-9]|3[0-1])) (\*|([1-9]|1[0-2])|\*\/([1-9]|1[0-2])) (\*|([0-6])|\*\/([0-6]))$/;
      if (!cronRegex.test(checkSchedule)) {
        return res.status(400).json({ error: 'Invalid cron expression' });
      }
    }

    // Validate maintenance window hours
    if (maintenanceWindowStart !== undefined && (maintenanceWindowStart < 0 || maintenanceWindowStart > 23)) {
      return res.status(400).json({ error: 'Maintenance window start must be between 0 and 23' });
    }

    if (maintenanceWindowEnd !== undefined && (maintenanceWindowEnd < 0 || maintenanceWindowEnd > 23)) {
      return res.status(400).json({ error: 'Maintenance window end must be between 0 and 23' });
    }

    const updateData = {};

    if (enabled !== undefined) updateData.enabled = enabled;
    if (checkSchedule !== undefined) updateData.checkSchedule = checkSchedule;
    if (autoUpdate !== undefined) updateData.autoUpdate = autoUpdate;
    if (maintenanceWindowEnabled !== undefined) updateData.maintenanceWindowEnabled = maintenanceWindowEnabled;
    if (maintenanceWindowStart !== undefined) updateData.maintenanceWindowStart = maintenanceWindowStart;
    if (maintenanceWindowEnd !== undefined) updateData.maintenanceWindowEnd = maintenanceWindowEnd;
    if (excludeInstances !== undefined) updateData.excludeInstances = excludeInstances;
    if (notifyOnAvailable !== undefined) updateData.notifyOnAvailable = notifyOnAvailable;
    if (notifyOnUpdate !== undefined) updateData.notifyOnUpdate = notifyOnUpdate;
    if (notifyOnFailure !== undefined) updateData.notifyOnFailure = notifyOnFailure;

    const config = await updateConfig(updateData);

    // If schedule changed, we need to restart the scheduler
    // This is handled by the schedulerService watching for config changes

    res.json(config);
  } catch (error) {
    console.error('[ContainerUpdates] Error updating config:', error);
    res.status(500).json({ error: 'Failed to update configuration' });
  }
});

// ===========================================
// Manual Operations
// ===========================================

/**
 * POST /api/container-updates/check
 * Manually trigger an update check
 */
router.post('/check', async (req, res) => {
  try {
    console.log('[ContainerUpdates] Manual update check triggered');
    const result = await checkAllUpdates();
    res.json(result);
  } catch (error) {
    console.error('[ContainerUpdates] Error during manual check:', error);
    res.status(500).json({ error: 'Failed to check for updates' });
  }
});

/**
 * POST /api/container-updates/check/:instanceId
 * Check a specific instance for updates
 */
router.post('/check/:instanceId', async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.instanceId }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Get container info
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      return res.status(404).json({ error: 'Container not found' });
    }

    const containerInfo = containers[0];
    const imageName = containerInfo.Image || 'traefik:latest';

    const result = await checkContainerUpdate(containerInfo.Id, imageName);

    // Log the check
    await prisma.containerUpdateLog.create({
      data: {
        instanceId: instance.id,
        instanceName: instance.name,
        currentImage: imageName,
        currentDigest: result.localDigest,
        newDigest: result.remoteDigest,
        updateAvailable: result.updateAvailable,
        updateApplied: false
      }
    });

    res.json({
      instanceId: instance.id,
      instanceName: instance.name,
      imageName,
      ...result
    });
  } catch (error) {
    console.error('[ContainerUpdates] Error checking instance:', error);
    res.status(500).json({ error: 'Failed to check instance for updates' });
  }
});

/**
 * POST /api/container-updates/update/:instanceId
 * Manually update a specific instance
 */
router.post('/update/:instanceId', async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.instanceId }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    console.log(`[ContainerUpdates] Manual update triggered for ${instance.name}`);

    await updateInstance(req.params.instanceId);

    res.json({
      success: true,
      message: `Instance ${instance.name} updated successfully`
    });
  } catch (error) {
    console.error('[ContainerUpdates] Error updating instance:', error);
    res.status(500).json({ error: error.message || 'Failed to update instance' });
  }
});

// ===========================================
// Logs & History
// ===========================================

/**
 * GET /api/container-updates/logs
 * Get update check logs
 */
router.get('/logs', async (req, res) => {
  try {
    const { instanceId, limit = 50, offset = 0 } = req.query;

    const where = {};
    if (instanceId) {
      where.instanceId = instanceId;
    }

    const [logs, total] = await Promise.all([
      prisma.containerUpdateLog.findMany({
        where,
        orderBy: { checkedAt: 'desc' },
        take: parseInt(limit),
        skip: parseInt(offset)
      }),
      prisma.containerUpdateLog.count({ where })
    ]);

    res.json({
      logs,
      total,
      limit: parseInt(limit),
      offset: parseInt(offset)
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
router.get('/pending', async (req, res) => {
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
router.delete('/logs', async (req, res) => {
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
router.get('/status', async (req, res) => {
  try {
    const config = await getUpdateConfig();
    const pendingUpdates = await getPendingUpdates();

    // Get instances info
    const instances = await prisma.traefikInstance.findMany({
      select: {
        id: true,
        name: true,
        status: true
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
        excluded: config.excludeInstances.length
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
