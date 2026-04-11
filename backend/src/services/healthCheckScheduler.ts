/**
 * Health Check Scheduler
 * Runs every 30 seconds, checks services whose interval has elapsed.
 * Detects status transitions and triggers notifications.
 * Uses a failure threshold (3 consecutive failures) before marking OFFLINE.
 */

import { ServiceStatus } from '@prisma/client';
import prisma from '../config/database.js';
import { performHealthCheck } from '../routes/services/healthCheck.js';
import { healthcheckRunsTotal, healthcheckChecksTotal, healthcheckDuration, healthcheckTransitions } from './metrics/registry.js';

const SCHEDULER_INTERVAL_MS = 30 * 1000; // Run every 30 seconds
const FAIL_THRESHOLD = 3; // Consecutive failures before OFFLINE

let isRunning = false;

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

    for (const service of services) {
      // Check if interval has elapsed since last check
      const intervalMs = (service.healthCheckInterval || 60) * 1000;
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
  }, 10000);

  // Then every 30 seconds
  setInterval(() => {
    runHealthChecks().catch(err => console.error('[HealthCheck] Scheduled run failed:', err));
  }, SCHEDULER_INTERVAL_MS);

  console.log(`[HealthCheck] Scheduler started — checking every ${SCHEDULER_INTERVAL_MS / 1000}s, threshold: ${FAIL_THRESHOLD} failures`);
}
