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
  isInMaintenanceWindow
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
  excludeInstances: string[];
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
 * Apply available updates (the only container-mutating path). Not wired to any
 * scan; its per-instance opt-in trigger is a later change (Lot B).
 */
async function runAutoUpdates(): Promise<{ updated: number }> {
  const config = await getUpdateConfig();
  return runAutoUpdatesImpl(config);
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
