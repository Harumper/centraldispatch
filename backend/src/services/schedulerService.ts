// SPDX-License-Identifier: AGPL-3.0-or-later
import cron from 'node-cron';
import { checkAllDynHosts } from './dynhostService.js';
import snapshotService from './snapshotService.js';
import {
  scanForUpdates,
  getUpdateConfig,
  cleanupOldLogs as cleanupContainerUpdateLogs
} from './containerUpdateService.js';
import {
  notifyBackupCompleted,
  notifyBackupFailed
} from './notificationService.js';
import { getSettings, onSettingsChange } from './appSettingsService.js';
import { applyLocalDnsMonitorSchedule, stopLocalDnsMonitor, isLocalDnsMonitorRunning, runLocalDnsMonitor } from './scheduler/localDnsMonitor.js';
import { applyCertSweepSchedule, stopCertSweep, isCertSweepRunning, runRecordedCertSweep } from './scheduler/certSweep.js';
import { applyBackendProbeSchedule, stopBackendProbeSweep } from './scheduler/backendProbeSweep.js';
import { applyCertRenewalSchedule, stopCertRenewal, startFilesModeAlert } from './scheduler/certRenewalTask.js';
import { engineLocal } from './certManager/role.js';
import { startCertFollower, stopCertFollower } from './certManager/certFollower.js';
import { startHandovers, stopHandovers } from './traefik/dispatcherTls/handover.js';

let dynHostTask: ReturnType<typeof cron.schedule> | null = null;
let backupTask: ReturnType<typeof cron.schedule> | null = null;
let containerUpdateTask: ReturnType<typeof cron.schedule> | null = null;
let currentContainerUpdateSchedule: string | null = null;

// Track current schedules to detect actual changes (avoid stop+start of unchanged tasks)
let currentBackupSchedule: { enabled: boolean; cron: string } | null = null;

interface SchedulerTaskStatus {
  running: boolean;
  schedule?: string;
  enabled?: boolean;
  description: string;
  autoUpdate?: boolean;
  lastCheckAt?: Date | null;
}

interface SchedulerStatus {
  dynHost: SchedulerTaskStatus;
  backup: SchedulerTaskStatus;
  containerUpdate: SchedulerTaskStatus;
  localDnsCheck: SchedulerTaskStatus;
  certCheck: SchedulerTaskStatus;
}

/**
 * (Re)apply backup + local DNS check schedules from AppSettings.
 * Idempotent: untouched tasks are left running.
 */
async function applyDynamicSchedules(): Promise<void> {
  const s = await getSettings();

  // Backup
  const wantBackup = { enabled: s.autoBackupEnabled, cron: s.autoBackupSchedule };
  if (!currentBackupSchedule || currentBackupSchedule.enabled !== wantBackup.enabled || currentBackupSchedule.cron !== wantBackup.cron) {
    if (backupTask) { backupTask.stop(); backupTask = null; }
    // Same guard as the local DNS and certificate sweeps: an impossible cron already stored disables the task cleanly
    // (said in the logs) instead of throwing from cron.schedule — an unhandled rejection that took the API down.
    if (wantBackup.enabled && !cron.validate(wantBackup.cron)) {
      console.log(`Scheduler: Auto-backup disabled (invalid cron "${wantBackup.cron}")`);
    } else if (wantBackup.enabled) {
      backupTask = cron.schedule(wantBackup.cron, async () => {
        try {
          console.log('[Scheduler] Starting automatic snapshot...');
          const result = await snapshotService.create({ level: 'full', source: 'scheduled' });
          console.log(`[Scheduler] Snapshot completed: ${result.stats.instances} instances, ${result.stats.domains} domains, ${result.stats.routes} routes`);
          await notifyBackupCompleted(result.path);
        } catch (error: unknown) {
          console.error('[Scheduler] Backup error:', error instanceof Error ? error.message : String(error));
          await notifyBackupFailed(error instanceof Error ? error.message : String(error));
        }
      });
      console.log(`Scheduler: Auto-backup scheduled (${wantBackup.cron})`);
    } else {
      console.log('Scheduler: Auto-backup disabled');
    }
    currentBackupSchedule = wantBackup;
  }

  // Split-DNS S4: local-resolution surveillance
  applyLocalDnsMonitorSchedule(s);
  // Canvas Lot 4: TLS certificate sweep
  applyCertSweepSchedule(s);
  // Track 2 brique 2-bis: scheduled backend TLS probe (bounded, stale results only)
  applyBackendProbeSchedule(s);
}

/**
 * Initialize all scheduled tasks
 */
export async function initScheduler(): Promise<void> {
  console.log('Initializing scheduler...');

  // DynHost check - runs every minute
  dynHostTask = cron.schedule('* * * * *', async () => {
    try {
      const results = await checkAllDynHosts();
      const updates = results.filter(r => r.changed);
      const errors = results.filter(r => r.error);
      if (updates.length > 0) console.log(`DynHost: ${updates.length} update(s) applied`);
      if (errors.length > 0) console.warn(`DynHost: ${errors.length} error(s)`);
    } catch (error: unknown) {
      console.error('DynHost scheduler error:', error);
    }
  });
  console.log('Scheduler: DynHost check every minute');

  await applyDynamicSchedules();

  // React to AppSettings updates: reapply schedules without restart.
  onSettingsChange(() => { void applyDynamicSchedules(); });

  // Container update check - schedule loaded from database
  await initContainerUpdateTask();

  // Certificate socle — lot CM: the cert-manager container runs the renewal; the API only follows it
  // (Dispatchers, agents, liveness). CERT_ENGINE=local (no Docker) keeps the C1 in-process schedule.
  if (engineLocal()) {
    applyCertRenewalSchedule();
    startFilesModeAlert().catch((e) => console.error('[Certs] files-mode check failed:', (e as Error).message)); // lot C1
  } else startCertFollower();
  startHandovers(); // lot C2: Master ↔ Dispatcher TLS handovers, without a certificate gap

  console.log('Scheduler initialized');
}

/** Public hook so the settings route can force a reload after writes. */
export async function reloadScheduler(): Promise<void> {
  await applyDynamicSchedules();
}

/**
 * Initialize or restart the container update task based on DB config
 */
async function initContainerUpdateTask(): Promise<void> {
  try {
    const config = await getUpdateConfig();

    // Stop existing task if any
    if (containerUpdateTask) {
      containerUpdateTask.stop();
      containerUpdateTask = null;
    }

    if (!config.enabled) {
      console.log('[Scheduler] Container update check is disabled');
      currentContainerUpdateSchedule = null;
      return;
    }

    const schedule = config.checkSchedule || '0 */6 * * *';

    containerUpdateTask = cron.schedule(schedule, async () => {
      try {
        console.log('[Scheduler] Starting container update check...');
        const result = await scanForUpdates();
        console.log(`[Scheduler] Container update check completed: ${result.checked} checked, ${result.updates.length} update(s) available`);

        // Cleanup old logs periodically
        await cleanupContainerUpdateLogs();
      } catch (error: unknown) {
        console.error('[Scheduler] Container update check error:', error instanceof Error ? error.message : String(error));
      }
    });

    currentContainerUpdateSchedule = schedule;
    console.log(`Scheduler: Container update check scheduled (${schedule})`);
  } catch (error: unknown) {
    console.error('[Scheduler] Failed to initialize container update task:', error instanceof Error ? error.message : String(error));
  }
}

/**
 * Reload container update task when config changes
 */
export async function reloadContainerUpdateTask(): Promise<void> {
  console.log('[Scheduler] Reloading container update task...');
  await initContainerUpdateTask();
}

/**
 * Stop all scheduled tasks
 */
export function stopScheduler(): void {
  if (dynHostTask) {
    dynHostTask.stop();
    dynHostTask = null;
  }
  if (backupTask) {
    backupTask.stop();
    backupTask = null;
  }
  if (containerUpdateTask) {
    containerUpdateTask.stop();
    containerUpdateTask = null;
  }
  stopLocalDnsMonitor();
  stopCertRenewal();
  stopCertFollower();
  stopHandovers();
  stopCertSweep();
  stopBackendProbeSweep();
  console.log('Scheduler stopped');
}

/**
 * Get scheduler status
 */
export async function getSchedulerStatus(): Promise<SchedulerStatus> {
  let containerUpdateConfig: Awaited<ReturnType<typeof getUpdateConfig>> | null = null;
  try {
    containerUpdateConfig = await getUpdateConfig();
  } catch {
    // Config may not exist yet
  }

  const settings = await getSettings();

  return {
    dynHost: {
      running: dynHostTask !== null,
      schedule: '* * * * *',
      description: 'DynHost IP check every minute'
    },
    backup: {
      running: backupTask !== null,
      enabled: settings.autoBackupEnabled,
      schedule: settings.autoBackupSchedule,
      description: 'Automatic configuration backup'
    },
    containerUpdate: {
      running: containerUpdateTask !== null,
      enabled: containerUpdateConfig?.enabled || false,
      schedule: currentContainerUpdateSchedule || containerUpdateConfig?.checkSchedule || '0 */6 * * *',
      autoUpdate: containerUpdateConfig?.autoUpdate || false,
      lastCheckAt: containerUpdateConfig?.lastCheckAt || null,
      description: 'Check and optionally auto-update container images'
    },
    certCheck: {
      running: isCertSweepRunning(),
      enabled: settings.certCheckEnabled,
      schedule: settings.certCheckSchedule,
      description: 'Probe the certificate really served by each Let\'s Encrypt domain (expiry, default cert, staging)'
    },
    localDnsCheck: {
      running: isLocalDnsMonitorRunning(),
      enabled: settings.localDnsCheckEnabled,
      schedule: settings.localDnsCheckSchedule,
      description: 'Re-check the TXT blocker, public cascade and Technitium health of split-DNS domains'
    }
  };
}

/** Manually trigger the split-DNS surveillance run (same as the scheduled one). */
export async function triggerCertCheck(): Promise<Awaited<ReturnType<typeof runRecordedCertSweep>>> {
  return runRecordedCertSweep();
}

export async function triggerLocalDnsCheck(): Promise<Awaited<ReturnType<typeof runLocalDnsMonitor>>> {
  return runLocalDnsMonitor();
}

/**
 * Manually trigger a full snapshot (equivalent to the nightly scheduled one).
 */
export async function triggerBackup(userId: string | null = null): Promise<Awaited<ReturnType<typeof snapshotService.create>>> {
  return snapshotService.create({ level: 'full', source: 'manual', createdBy: userId });
}

export default {
  initScheduler,
  stopScheduler,
  getSchedulerStatus,
  triggerBackup,
  triggerLocalDnsCheck,
  reloadContainerUpdateTask
};
