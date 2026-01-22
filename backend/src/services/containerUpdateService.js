// ===========================================
// Container Update Service
// Handles automatic checking and updating of Docker containers
// ===========================================

import { PrismaClient } from '@prisma/client';
import Docker from 'dockerode';
import axios from 'axios';
import {
  notifyContainerUpdateAvailable,
  notifyContainerUpdated
} from './notificationService.js';
import { logError } from './errorLogService.js';

const prisma = new PrismaClient();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

// ===========================================
// Image Digest Checking
// ===========================================

/**
 * Get the local digest of a container's image
 */
async function getLocalImageDigest(containerId) {
  try {
    const container = docker.getContainer(containerId);
    const info = await container.inspect();
    const imageId = info.Image;

    const image = docker.getImage(imageId);
    const imageInfo = await image.inspect();

    // RepoDigests contains the registry digest
    const repoDigests = imageInfo.RepoDigests || [];
    if (repoDigests.length > 0) {
      // Format: "traefik:latest@sha256:abc123..."
      const digest = repoDigests[0].split('@')[1];
      return digest;
    }

    // Fallback to image ID
    return imageInfo.Id;
  } catch (error) {
    console.error(`[ContainerUpdate] Error getting local digest:`, error.message);
    return null;
  }
}

/**
 * Get the remote digest from Docker Hub or registry
 */
async function getRemoteImageDigest(imageName) {
  try {
    // Parse image name
    let registry = 'registry-1.docker.io';
    let repository = imageName;
    let tag = 'latest';

    // Handle tag
    if (repository.includes(':')) {
      const parts = repository.split(':');
      repository = parts[0];
      tag = parts[1];
    }

    // Handle registry prefix
    if (repository.includes('/') && repository.split('/')[0].includes('.')) {
      const parts = repository.split('/');
      registry = parts[0];
      repository = parts.slice(1).join('/');
    }

    // Add library/ prefix for official images
    if (!repository.includes('/')) {
      repository = `library/${repository}`;
    }

    // Get auth token for Docker Hub
    let token = null;
    if (registry === 'registry-1.docker.io') {
      const authResponse = await axios.get(
        `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`
      );
      token = authResponse.data.token;
    }

    // Get manifest
    const manifestUrl = `https://${registry}/v2/${repository}/manifests/${tag}`;
    const headers = {
      'Accept': 'application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json'
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await axios.head(manifestUrl, { headers });

    // The digest is in the Docker-Content-Digest header
    return response.headers['docker-content-digest'];
  } catch (error) {
    console.error(`[ContainerUpdate] Error getting remote digest for ${imageName}:`, error.message);
    return null;
  }
}

/**
 * Check if an update is available for a container
 */
async function checkContainerUpdate(containerId, imageName) {
  const localDigest = await getLocalImageDigest(containerId);
  const remoteDigest = await getRemoteImageDigest(imageName);

  if (!localDigest || !remoteDigest) {
    return {
      updateAvailable: false,
      error: 'Could not determine image digests',
      localDigest,
      remoteDigest
    };
  }

  const updateAvailable = localDigest !== remoteDigest;

  return {
    updateAvailable,
    localDigest,
    remoteDigest,
    error: null
  };
}

// ===========================================
// Configuration Management
// ===========================================

/**
 * Get or create the update configuration
 */
async function getUpdateConfig() {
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

  return config;
}

/**
 * Update the configuration
 */
async function updateConfig(data) {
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
 * Check if we're within the maintenance window
 */
function isInMaintenanceWindow(config) {
  if (!config.maintenanceWindowEnabled) {
    return true; // No window configured, always allowed
  }

  const now = new Date();
  const currentHour = now.getHours();

  const start = config.maintenanceWindowStart;
  const end = config.maintenanceWindowEnd;

  // Handle overnight window (e.g., 22:00 - 05:00)
  if (start > end) {
    return currentHour >= start || currentHour < end;
  }

  // Normal window (e.g., 02:00 - 05:00)
  return currentHour >= start && currentHour < end;
}

// ===========================================
// Update Operations
// ===========================================

/**
 * Pull the latest image for a container
 */
async function pullLatestImage(imageName) {
  return new Promise((resolve, reject) => {
    docker.pull(imageName, (err, stream) => {
      if (err) {
        return reject(err);
      }

      docker.modem.followProgress(stream, (err, output) => {
        if (err) {
          return reject(err);
        }
        resolve(output);
      });
    });
  });
}

/**
 * Update a single Traefik instance
 */
async function updateInstance(instanceId) {
  const instance = await prisma.traefikInstance.findUnique({
    where: { id: instanceId }
  });

  if (!instance) {
    throw new Error(`Instance ${instanceId} not found`);
  }

  console.log(`[ContainerUpdate] Updating instance: ${instance.name}`);

  try {
    // Get the container
    const containers = await docker.listContainers({
      all: true,
      filters: { name: [instance.containerName] }
    });

    if (containers.length === 0) {
      throw new Error(`Container ${instance.containerName} not found`);
    }

    const containerInfo = containers[0];
    const container = docker.getContainer(containerInfo.Id);

    // Pull the latest image
    const imageName = containerInfo.Image || 'traefik:latest';
    console.log(`[ContainerUpdate] Pulling latest image: ${imageName}`);
    await pullLatestImage(imageName);

    // Stop the container
    if (containerInfo.State === 'running') {
      console.log(`[ContainerUpdate] Stopping container: ${instance.containerName}`);
      await container.stop();
    }

    // Remove the old container
    console.log(`[ContainerUpdate] Removing old container: ${instance.containerName}`);
    await container.remove();

    // Import traefikService dynamically to avoid circular dependency
    const traefikServiceModule = await import('./traefikService.js');
    const traefikService = traefikServiceModule.default;

    // Re-deploy the instance (this will create a new container with the latest image)
    console.log(`[ContainerUpdate] Re-deploying instance: ${instance.name}`);
    await traefikService.deployInstance(instanceId);

    // Log the update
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

    // Update config tracking
    await prisma.containerUpdateConfig.update({
      where: { id: 'default' },
      data: { lastUpdateAt: new Date() }
    });

    console.log(`[ContainerUpdate] Successfully updated instance: ${instance.name}`);
    return { success: true };

  } catch (error) {
    console.error(`[ContainerUpdate] Failed to update instance ${instance.name}:`, error);

    // Log critical error
    await logError({
      service: 'containerUpdate',
      operation: 'updateInstance',
      error,
      severity: 'CRITICAL',
      instanceId: instance.id,
      instanceName: instance.name,
      metadata: { containerName: instance.containerName }
    });

    // Log the failure
    await prisma.containerUpdateLog.create({
      data: {
        instanceId: instance.id,
        instanceName: instance.name,
        currentImage: 'traefik:latest',
        updateAvailable: true,
        updateApplied: true,
        success: false,
        error: error.message
      }
    });

    throw error;
  }
}

// ===========================================
// Scheduled Check
// ===========================================

/**
 * Check all instances for available updates
 */
async function checkAllUpdates() {
  const config = await getUpdateConfig();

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

  const results = [];

  for (const instance of instances) {
    try {
      // Get container info
      const containers = await docker.listContainers({
        all: true,
        filters: { name: [instance.containerName] }
      });

      if (containers.length === 0) {
        console.log(`[ContainerUpdate] Container not found for ${instance.name}`);
        continue;
      }

      const containerInfo = containers[0];
      const imageName = containerInfo.Image || 'traefik:latest';

      // Check for updates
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

        // Send notification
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
          } catch (updateError) {
            console.error(`[ContainerUpdate] Auto-update failed for ${instance.name}:`, updateError);
            if (config.notifyOnFailure) {
              await notifyContainerUpdated(instance.name, false, updateError.message);
            }
          }
        }
      } else {
        console.log(`[ContainerUpdate] ${instance.name} is up to date`);
      }

    } catch (error) {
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

/**
 * Get recent update logs
 */
async function getUpdateLogs(limit = 50) {
  return prisma.containerUpdateLog.findMany({
    orderBy: { checkedAt: 'desc' },
    take: limit
  });
}

/**
 * Get pending updates (available but not applied)
 */
async function getPendingUpdates() {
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
async function cleanupOldLogs() {
  const thirtyDaysAgo = new Date();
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
  getUpdateConfig,
  updateConfig,
  checkContainerUpdate,
  checkAllUpdates,
  updateInstance,
  getUpdateLogs,
  getPendingUpdates,
  cleanupOldLogs,
  isInMaintenanceWindow,
  pullLatestImage
};
