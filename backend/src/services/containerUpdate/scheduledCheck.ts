import prisma from '../../config/database.js';
import Docker from 'dockerode';
import {
  notifyContainerUpdateAvailable,
  notifyContainerUpdated
} from '../notificationService.js';
import { checkContainerUpdate } from './imageDigestService.js';
import { updateInstance } from './updateOperations.js';
import { TRAEFIK_IMAGE } from '../traefik/dockerClient.js';
const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });

interface UpdateConfig {
  enabled: boolean;
  autoUpdate: boolean;
  excludeInstances: string[];
  notifyOnAvailable?: boolean;
  notifyOnUpdate?: boolean;
  notifyOnFailure?: boolean;
  maintenanceWindowEnabled?: boolean;
  maintenanceWindowStart?: number;
  maintenanceWindowEnd?: number;
}

interface CheckAllResult {
  checked: number;
  updates: Array<{
    instanceId: string;
    instanceName: string;
    imageName: string;
    [key: string]: unknown;
  }>;
}

/**
 * Check if we're within the maintenance window.
 */
function isInMaintenanceWindow(config: UpdateConfig): boolean {
  if (!config.maintenanceWindowEnabled) {
    return true;
  }

  const now = new Date();
  const currentHour = now.getHours();

  const start = config.maintenanceWindowStart!;
  const end = config.maintenanceWindowEnd!;

  // Handle overnight window (e.g., 22:00 - 05:00)
  if (start > end) {
    return currentHour >= start || currentHour < end;
  }

  // Normal window (e.g., 02:00 - 05:00)
  return currentHour >= start && currentHour < end;
}

/**
 * Check all running instances for available updates.
 * Optionally auto-updates if configured and within maintenance window.
 */
async function checkAllUpdates(config: UpdateConfig): Promise<CheckAllResult> {
  if (!config.enabled) {
    console.log('[ContainerUpdate] Update checking is disabled');
    return { checked: 0, updates: [] };
  }

  console.log('[ContainerUpdate] Starting update check for all instances');

  const instances = await prisma.traefikInstance.findMany({
    where: {
      status: 'RUNNING',
      id: {
        notIn: config.excludeInstances
      }
    }
  });

  const results: CheckAllResult['updates'] = [];

  for (const instance of instances) {
    try {
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        console.log(`[ContainerUpdate] Container not found for ${instance.name}`);
        continue;
      }

      const containerInfo = containers[0];
      // containerInfo.Image can be a sha256 digest — inspect to get the real image name
      const containerDetails = await docker.getContainer(containerInfo.Id).inspect();
      const imageName = containerDetails.Config?.Image || containerInfo.Image || TRAEFIK_IMAGE;

      const checkResult = await checkContainerUpdate(containerInfo.Id, imageName);

      // Log the check
      await prisma.containerUpdateLog.create({
        data: {
          instanceId: instance.id,
          instanceName: instance.name,
          currentImage: imageName,
          currentDigest: checkResult.localDigest,
          newDigest: checkResult.remoteDigest,
          updateAvailable: checkResult.updateAvailable,
          updateApplied: false
        }
      });

      if (checkResult.updateAvailable) {
        console.log(`[ContainerUpdate] Update available for ${instance.name}`);
        results.push({
          instanceId: instance.id,
          instanceName: instance.name,
          imageName,
          ...checkResult
        });

        if (config.notifyOnAvailable) {
          await notifyContainerUpdateAvailable(instance.name, imageName, checkResult.remoteDigest);
        }

        // Auto-update if enabled and within maintenance window
        if (config.autoUpdate && isInMaintenanceWindow(config)) {
          console.log(`[ContainerUpdate] Auto-updating ${instance.name}`);
          try {
            await updateInstance(instance.id);
            if (config.notifyOnUpdate) {
              await notifyContainerUpdated(instance.name, true);
            }
          } catch (updateError: unknown) {
            console.error(`[ContainerUpdate] Auto-update failed for ${instance.name}:`, updateError);
            if (config.notifyOnFailure) {
              await notifyContainerUpdated(instance.name, false, updateError instanceof Error ? updateError.message : String(updateError));
            }
          }
        }
      } else {
        console.log(`[ContainerUpdate] ${instance.name} is up to date`);
      }

    } catch (error: unknown) {
      console.error(`[ContainerUpdate] Error checking ${instance.name}:`, error);
    }
  }

  // Update last check time
  await prisma.containerUpdateConfig.update({
    where: { id: 'default' },
    data: { lastCheckAt: new Date() }
  });

  console.log(`[ContainerUpdate] Check complete. ${results.length} update(s) available.`);

  return {
    checked: instances.length,
    updates: results
  };
}

export { checkAllUpdates, isInMaintenanceWindow };
export type { CheckAllResult, UpdateConfig };
