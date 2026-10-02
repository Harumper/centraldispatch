// SPDX-License-Identifier: AGPL-3.0-or-later
// ===========================================
// Container Update Routes — Operations
// Configuration + Manual check/update operations
// ===========================================

import { Router } from 'express';
import prisma from '../../config/database.js';
import { TRAEFIK_IMAGE, findContainerByName } from '../../services/traefik/dockerClient.js';
import {
  getUpdateConfig,
  updateConfig,
  scanForUpdates,
  checkContainerUpdate,
  startUpdateJob
} from '../../services/containerUpdateService.js';
import { startAutoUpdatesJob, getAutoUpdatesJob } from '../../services/containerUpdate/autoUpdateJob.js';
import type { ContainerUpdateConfigDTO } from '../../types/settings.js';
import Docker from 'dockerode';
import updateStreamRouter from './updateStream.js';
import { requirePermission } from '../../middleware/roleAuth.js';
import { validateBody } from '../../middleware/validateBody.js';
import { UpdateContainerConfigSchema, RunAutoUpdatesSchema } from '../../schemas/containerUpdates.js';
import type { RunAutoUpdatesInput } from '../../schemas/containerUpdates.js';

const router = Router();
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
router.patch('/config', requirePermission('containers:update'), validateBody(UpdateContainerConfigSchema), async (req, res) => {
  try {
    const {
      enabled,
      checkSchedule,
      autoUpdate,
      maintenanceWindowEnabled,
      maintenanceWindowStart,
      maintenanceWindowEnd,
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

    const updateData: Partial<ContainerUpdateConfigDTO> = {};

    if (enabled !== undefined) updateData.enabled = enabled;
    if (checkSchedule !== undefined) updateData.checkSchedule = checkSchedule;
    if (autoUpdate !== undefined) updateData.autoUpdate = autoUpdate;
    if (maintenanceWindowEnabled !== undefined) updateData.maintenanceWindowEnabled = maintenanceWindowEnabled;
    if (maintenanceWindowStart !== undefined) updateData.maintenanceWindowStart = maintenanceWindowStart;
    if (maintenanceWindowEnd !== undefined) updateData.maintenanceWindowEnd = maintenanceWindowEnd;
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
router.post('/check', requirePermission('containers:update'), async (req, res) => {
  try {
    console.log('[ContainerUpdates] Manual update check triggered');
    const result = await scanForUpdates();
    res.json(result);
  } catch (error) {
    console.error('[ContainerUpdates] Error during manual check:', error);
    res.status(500).json({ error: 'Failed to check for updates' });
  }
});

/**
 * POST /api/container-updates/run-auto-updates  { target?: 'opt-in' | 'all-available' }
 * Manually trigger an update run (async). This can recreate several containers,
 * so it runs as a background job — returns 202 + jobId; poll the status endpoint
 * below.
 *  - 'opt-in' (default): gated by the global master switch + per-instance opt-in
 *    + maintenance window (see runAutoUpdates).
 *  - 'all-available': manual "update all" — every instance with an update
 *    available, those three guards lifted, audit-logged (CONTAINER_UPDATE_ALL).
 */
router.post('/run-auto-updates', requirePermission('containers:update'), validateBody(RunAutoUpdatesSchema), async (req, res) => {
  try {
    const { target } = req.body as RunAutoUpdatesInput;
    console.log(`[ContainerUpdates] Manual update run triggered (target=${target})`);
    const { jobId, alreadyRunning } = startAutoUpdatesJob({ target, userId: req.session?.user?.id ?? null });
    res.status(202).json({ jobId, alreadyRunning });
  } catch (error) {
    console.error('[ContainerUpdates] Error starting auto-update run:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to start auto-updates' });
  }
});

/**
 * GET /api/container-updates/run-auto-updates/:jobId
 * Poll the status of a background auto-update run.
 */
router.get('/run-auto-updates/:jobId', requirePermission('containers:update'), async (req, res) => {
  const job = getAutoUpdatesJob(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  res.json(job);
});

/**
 * POST /api/container-updates/check/:instanceId
 * Check a specific instance for updates
 */
router.post('/check/:instanceId', requirePermission('containers:update'), async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.instanceId }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    // Get container info (exact name match)
    const containerInfo = await findContainerByName(instance.containerName, { client: docker });

    if (!containerInfo) {
      return res.status(404).json({ error: 'Container not found' });
    }

    const imageName = containerInfo.Image || TRAEFIK_IMAGE;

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
 * Start an async update job. Returns 202 with jobId immediately.
 */
router.post('/update/:instanceId', requirePermission('containers:update'), async (req, res) => {
  try {
    const instance = await prisma.traefikInstance.findUnique({
      where: { id: req.params.instanceId }
    });

    if (!instance) {
      return res.status(404).json({ error: 'Instance not found' });
    }

    console.log(`[ContainerUpdates] Manual update triggered for ${instance.name}`);

    const result = startUpdateJob(req.params.instanceId, instance.name);
    res.status(202).json(result);
  } catch (error) {
    console.error('[ContainerUpdates] Error starting update:', error);
    res.status(500).json({ error: (error as Error).message || 'Failed to start update' });
  }
});

// Mount SSE stream sub-router
router.use('/', updateStreamRouter);

export default router;
