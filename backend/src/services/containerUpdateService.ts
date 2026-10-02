// SPDX-License-Identifier: AGPL-3.0-or-later
import { ContainerUpdateConfig } from '@prisma/client';
import prisma from '../config/database.js';
import { checkContainerUpdate } from './containerUpdate/imageDigestService.js';
import {
  getUpdateLogs,
  getPendingUpdates,
  cleanupOldLogs
} from './containerUpdate/updateLogService.js';
import { pullLatestImage, updateInstance, updateInstanceWithProgress } from './containerUpdate/updateOperations.js';
import { startUpdateJob } from './containerUpdate/updateWorker.js';
import { updateProgressEmitter } from './containerUpdate/updateProgressEmitter.js';
import {
  scanForUpdates as scanForUpdatesImpl,
  runAutoUpdates as runAutoUpdatesImpl,
  isInMaintenanceWindow,
  type AutoUpdateProgress,
  type RunAutoUpdatesOptions
} from './containerUpdate/scheduledCheck.js';
import type { ContainerUpdateConfigDTO } from '../types/index.js';
import type { CheckAllResult } from './containerUpdate/scheduledCheck.js';

interface UpdateConfig {
  id: string;
  enabled: boolean;
  checkSchedule: string;
  autoUpdate: boolean;
  maintenanceWindowEnabled?: boolean;
  maintenanceWindowStart?: number;
  maintenanceWindowEnd?: number;
  notifyOnAvailable?: boolean;
  notifyOnUpdate?: boolean;
  notifyOnFailure?: boolean;
  lastCheckAt?: Date | null;
  lastUpdateAt?: Date | null;
}

/**
 * Get or create the update configuration.
 */
async function getUpdateConfig(): Promise<UpdateConfig> {
  let config = await prisma.containerUpdateConfig.findUnique({
    where: { id: 'default' }
  });

  if (!config) {
    config = await prisma.containerUpdateConfig.create({
      data: {
        id: 'default',
        enabled: false,
        checkSchedule: '0 */6 * * *',
        autoUpdate: false
      }
    });
  }

  return config as unknown as UpdateConfig;
}

/**
 * Update the configuration.
 */
async function updateConfig(data: Partial<ContainerUpdateConfigDTO>): Promise<ContainerUpdateConfig> {
  return prisma.containerUpdateConfig.upsert({
    where: { id: 'default' },
    update: data,
    create: {
      id: 'default',
      ...data
    }
  });
}

/**
 * Scan all instances for available updates (read-only: detect + notify + log).
 * Never mutates a container. Used by the scheduled cron and the manual /check route.
 */
async function scanForUpdates(): Promise<CheckAllResult> {
  const config = await getUpdateConfig();
  return scanForUpdatesImpl(config);
}

/**
 * Apply available updates on opt-in instances (the only container-mutating path).
 * AND-gated: global master switch + per-instance opt-in + maintenance window.
 * Triggered manually only (never by a scan). `onProgress` streams per-instance
 * advancement to the caller (used by the async run-auto-updates job).
 */
async function runAutoUpdates(
  onProgress?: AutoUpdateProgress, options?: RunAutoUpdatesOptions
): Promise<{ updated: number; total: number }> {
  const config = await getUpdateConfig();
  return runAutoUpdatesImpl(config, onProgress, options);
}

export {
  getUpdateConfig,
  updateConfig,
  checkContainerUpdate,
  scanForUpdates,
  runAutoUpdates,
  updateInstance,
  updateInstanceWithProgress,
  startUpdateJob,
  updateProgressEmitter,
  getUpdateLogs,
  getPendingUpdates,
  cleanupOldLogs,
  isInMaintenanceWindow,
  pullLatestImage
};
