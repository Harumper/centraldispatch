// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Update outcome writers (DB log rows + notifications), extracted from
 * updateOperations (Q2): pure side-effect writers, no contact with the
 * swap/rollback path. Same rows, same notifications.
 */
import prisma from '../../config/database.js';
import { logError } from '../errorLogService.js';

export async function logUpdateSuccess(
  instance: { id: string; name: string },
  imageName: string
): Promise<void> {
  // Mark all pending check entries for this instance as applied
  await prisma.containerUpdateLog.updateMany({
    where: {
      instanceId: instance.id,
      updateAvailable: true,
      updateApplied: false
    },
    data: {
      updateApplied: true,
      appliedAt: new Date()
    }
  });
  await prisma.containerUpdateLog.create({
    data: {
      instanceId: instance.id,
      instanceName: instance.name,
      currentImage: imageName,
      currentDigest: null,
      newDigest: null,
      updateAvailable: true,
      updateApplied: true,
      success: true,
      appliedAt: new Date()
    }
  });
  await prisma.containerUpdateConfig.update({
    where: { id: 'default' },
    data: { lastUpdateAt: new Date() }
  });
  console.log(`[ContainerUpdate] Successfully updated instance: ${instance.name}`);
}

export async function logUpdateFailure(
  instance: { id: string; name: string; containerName: string },
  error: unknown
): Promise<void> {
  await logError({
    service: 'containerUpdate',
    operation: 'updateInstance',
    error,
    severity: 'CRITICAL',
    instanceId: instance.id,
    instanceName: instance.name,
    metadata: { containerName: instance.containerName }
  });
  await prisma.containerUpdateLog.create({
    data: {
      instanceId: instance.id,
      instanceName: instance.name,
      currentImage: 'unknown',
      updateAvailable: true,
      updateApplied: true,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    }
  });
}
