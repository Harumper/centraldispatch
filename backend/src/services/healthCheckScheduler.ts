// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Health Check Scheduler
 * Runs every 30 seconds, checks services whose interval has elapsed.
 * Detects status transitions and triggers notifications.
 * Uses a failure threshold (3 consecutive failures) before marking OFFLINE.
 */

import { ServiceStatus } from '@prisma/client';
import Docker from 'dockerode';
import prisma from '../config/database.js';
import { performHealthCheck } from '../routes/services/healthCheck.js';
import { healthcheckRunsTotal, healthcheckChecksTotal, healthcheckDuration, healthcheckTransitions } from './metrics/registry.js';
import { findContainerByName } from './traefik/dockerClient.js';
import { startBackendReachabilitySweep } from './backendReachability.js';
import { getSettings } from './appSettingsService.js';

const SCHEDULER_INTERVAL_MS = 30 * 1000; // Run every 30 seconds
const FAIL_THRESHOLD = 3; // Consecutive failures before OFFLINE
const INSTANCE_DOWN_THRESHOLD = 2; // Consecutive down checks before alerting (debounce deploys)

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });
const instanceDownCounts = new Map<string, number>();

let isRunning = false;
let isCheckingInstances = false;

async function runHealthChecks(): Promise<void> {
  if (isRunning) return; // Prevent overlap
  isRunning = true;

  try {
    healthcheckRunsTotal.inc();
    const timerEnd = healthcheckDuration.startTimer();
    const now = new Date();
    const services = await prisma.service.findMany({
      where: {
        healthCheckMethod: { not: 'NONE' },
        archivedAt: null, // Skip archived services
      },
      include: { backends: { include: { backend: true } } },
    });

    // A2: services without their own interval follow AppSettings.globalHealthCheckIntervalSec (default 60 s)
    const defaultIntervalSec = (await getSettings()).globalHealthCheckIntervalSec || 60;
    for (const service of services) {
      // Check if interval has elapsed since last check
      const intervalMs = (service.healthCheckInterval || defaultIntervalSec) * 1000;
      const lastCheck = service.lastCheckedAt?.getTime() || 0;
      if (now.getTime() - lastCheck < intervalMs) continue;

      const previousStatus = service.status;
      const { status: newStatusStr } = await performHealthCheck(service, service.backends);
      const newStatus = newStatusStr as ServiceStatus;
      healthcheckChecksTotal.inc({ result: newStatus === 'ONLINE' ? 'success' : 'failure' });

      let failCount = service.failCount || 0;
      let finalStatus = previousStatus;

      if (newStatus === 'OFFLINE') {
        failCount++;
        // Only transition to OFFLINE after threshold consecutive failures
        if (failCount >= FAIL_THRESHOLD) {
          finalStatus = 'OFFLINE';
        }
        // Keep previous status if under threshold (grace period)
      } else if (newStatus === 'ONLINE') {
        failCount = 0;
        finalStatus = 'ONLINE';
      } else {
        finalStatus = newStatus;
      }

      // Update service status atomically.
      // Race-safe: the scheduler is serialized via the isRunning flag (only one
      // runHealthChecks executes at a time), and manual health checks from the
      // API do not modify failCount, so this update cannot overwrite a more
      // recent result from a concurrent check.
      await prisma.service.update({
        where: { id: service.id },
        data: { status: finalStatus, lastCheckedAt: now, failCount },
      });

      // Detect status transitions and notify
      if (previousStatus !== finalStatus) {
        healthcheckTransitions.inc({ from: previousStatus, to: finalStatus });
        if (finalStatus === 'OFFLINE' && previousStatus !== 'OFFLINE') {
          console.log(`[HealthCheck] ${service.name} went OFFLINE (${failCount} failures)`);
          triggerNotification('unhealthy', service.name, `Service is not responding after ${failCount} checks`);
        } else if (finalStatus === 'ONLINE' && previousStatus === 'OFFLINE') {
          console.log(`[HealthCheck] ${service.name} recovered to ONLINE`);
          triggerNotification('recovered', service.name);
        }
      }
    }
    timerEnd();
  } catch (error) {
    console.error('[HealthCheck] Scheduler error:', error);
  } finally {
    isRunning = false;
  }
}

/**
 * Liveness check for Traefik instance containers. The service health check
 * only probes backends — nothing watched the Traefik containers themselves,
 * so an instance going down raised no alert. This fills that gap: an instance
 * that should be RUNNING but whose container isn't → status ERROR + alert
 * (after a short debounce to ignore transient deploy windows); recovery flips
 * it back and notifies.
 */
async function runInstanceLivenessChecks(): Promise<void> {
  if (isCheckingInstances) return;
  isCheckingInstances = true;
  try {
    const instances = await prisma.traefikInstance.findMany();
    for (const inst of instances) {
      // Skip instances that are not expected to be running.
      if (inst.status === 'STOPPED' || inst.status === 'PENDING') {
        instanceDownCounts.delete(inst.id);
        continue;
      }

      const info = await findContainerByName(inst.containerName, { client: docker });
      const running = !!info && info.State === 'running';

      if (running) {
        instanceDownCounts.delete(inst.id);
        if (inst.status === 'ERROR') {
          await prisma.traefikInstance.update({ where: { id: inst.id }, data: { status: 'RUNNING' } });
          console.log(`[Liveness] Traefik instance ${inst.name} recovered`);
          triggerInstanceNotification('started', inst.name);
        }
        continue;
      }

      // Container is down. Debounce before alerting to avoid deploy false-alarms.
      const count = (instanceDownCounts.get(inst.id) || 0) + 1;
      instanceDownCounts.set(inst.id, count);
      if (count >= INSTANCE_DOWN_THRESHOLD && inst.status === 'RUNNING') {
        await prisma.traefikInstance.update({ where: { id: inst.id }, data: { status: 'ERROR' } });
        console.log(`[Liveness] Traefik instance ${inst.name} is DOWN (${count} checks)`);
        triggerInstanceNotification('stopped', inst.name);
      }
    }
  } catch (error) {
    console.error('[Liveness] Instance check error:', error);
  } finally {
    isCheckingInstances = false;
  }
}

async function triggerInstanceNotification(type: 'stopped' | 'started', name: string): Promise<void> {
  try {
    const { notifyContainerStopped, notifyContainerStarted } = await import('./notification/eventNotifiers.js');
    if (type === 'stopped') await notifyContainerStopped(name);
    else await notifyContainerStarted(name);
  } catch (err) {
    console.error(`[Liveness] Failed to send ${type} notification for ${name}:`, err);
  }
}

/**
 * Trigger notification for health events (fire-and-forget).
 */
async function triggerNotification(type: 'unhealthy' | 'recovered', serviceName: string, error?: string): Promise<void> {
  try {
    // Dynamic import to avoid circular dependencies
    const { notifyServiceUnhealthy, notifyServiceRecovered } = await import('./notification/eventNotifiers.js');
    if (type === 'unhealthy') {
      await notifyServiceUnhealthy(serviceName, error || 'Service is not responding');
    } else {
      await notifyServiceRecovered(serviceName);
    }
  } catch (err) {
    console.error(`[HealthCheck] Failed to send ${type} notification for ${serviceName}:`, err);
  }
}

/**
 * Start the health check scheduler.
 * Call this once from the app entry point.
 */
export function startHealthCheckScheduler(): void {
  // Run once at startup (after 10s delay to let services initialize)
  setTimeout(() => {
    runHealthChecks().catch(err => console.error('[HealthCheck] Initial run failed:', err));
    runInstanceLivenessChecks().catch(err => console.error('[Liveness] Initial run failed:', err));
  }, 10000);

  // Then every 30 seconds
  setInterval(() => {
    runHealthChecks().catch(err => console.error('[HealthCheck] Scheduled run failed:', err));
    runInstanceLivenessChecks().catch(err => console.error('[Liveness] Scheduled run failed:', err));
  }, SCHEDULER_INTERVAL_MS);

  // B3: host-level reachability of every backend (was manual-only → "Last checked: Never")
  startBackendReachabilitySweep();

  console.log(`[HealthCheck] Scheduler started — checking every ${SCHEDULER_INTERVAL_MS / 1000}s, threshold: ${FAIL_THRESHOLD} failures`);
  console.log(`[Liveness] Traefik instance liveness monitoring enabled (alert after ${INSTANCE_DOWN_THRESHOLD} down checks)`);
}
