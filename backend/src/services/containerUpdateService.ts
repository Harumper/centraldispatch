import { PrismaClient, ContainerUpdateConfig } from '@prisma/client';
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
  checkAllUpdates as checkAllUpdatesImpl,
  isInMaintenanceWindow
} from './containerUpdate/scheduledCheck.js';
import type { ContainerUpdateConfigDTO } from '../types/index.js';
import type { CheckAllResult } from './containerUpdate/scheduledCheck.js';

const prisma = new PrismaClient();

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
 * Check all instances for available updates (delegates to scheduledCheck module).
 */
async function checkAllUpdates(): Promise<CheckAllResult> {
  const config = await getUpdateConfig();
  return checkAllUpdatesImpl(config);
}

export {
  getUpdateConfig,
  updateConfig,
  checkContainerUpdate,
  checkAllUpdates,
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
