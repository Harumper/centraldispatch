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
import {
  checkAndRenewCertificates,
  getCertificatesExpiringSoon,
} from './scheduler/certRenewal.js';
import { getSettings, onSettingsChange } from './appSettingsService.js';
import { applyLocalDnsMonitorSchedule, stopLocalDnsMonitor, isLocalDnsMonitorRunning, runLocalDnsMonitor } from './scheduler/localDnsMonitor.js';

// Re-export for backward compatibility
export { getCertificatesExpiringSoon };

let dynHostTask: ReturnType<typeof cron.schedule> | null = null;
let backupTask: ReturnType<typeof cron.schedule> | null = null;
let certRenewalTask: ReturnType<typeof cron.schedule> | null = null;
let containerUpdateTask: ReturnType<typeof cron.schedule> | null = null;
let currentContainerUpdateSchedule: string | null = null;

// Track current schedules to detect actual changes (avoid stop+start of unchanged tasks)
let currentBackupSchedule: { enabled: boolean; cron: string } | null = null;
let currentCertSchedule: { enabled: boolean; cron: string } | null = null;

interface SchedulerTaskStatus {
  running: boolean;
  schedule?: string;
  enabled?: boolean;
  description: string;
  renewDaysBefore?: number;
  autoUpdate?: boolean;
  lastCheckAt?: Date | null;
}

interface SchedulerStatus {
  dynHost: SchedulerTaskStatus;
  backup: SchedulerTaskStatus;
  certRenewal: SchedulerTaskStatus;
  containerUpdate: SchedulerTaskStatus;
  localDnsCheck: SchedulerTaskStatus;
}

/**
 * (Re)apply backup + cert renewal schedules from AppSettings.
 * Idempotent: untouched tasks are left running.
 */
async function applyDynamicSchedules(): Promise<void> {
  const s = await getSettings();

  // Backup
  const wantBackup = { enabled: s.autoBackupEnabled, cron: s.autoBackupSchedule };
  if (!currentBackupSchedule || currentBackupSchedule.enabled !== wantBackup.enabled || currentBackupSchedule.cron !== wantBackup.cron) {
    if (backupTask) { backupTask.stop(); backupTask = null; }
    if (wantBackup.enabled) {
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

  // Cert renewal
  const wantCert = { enabled: s.certRenewalEnabled, cron: s.certRenewalSchedule };
  if (!currentCertSchedule || currentCertSchedule.enabled !== wantCert.enabled || currentCertSchedule.cron !== wantCert.cron) {
    if (certRenewalTask) { certRenewalTask.stop(); certRenewalTask = null; }
    if (wantCert.enabled) {
      certRenewalTask = cron.schedule(wantCert.cron, async () => {
        try {
          console.log('[Scheduler] Checking certificate expiration...');
          const result = await checkAndRenewCertificates();
          if (result.renewed > 0) console.log(`[Scheduler] Renewed ${result.renewed} certificate(s)`);
          if (result.errors.length > 0) console.warn(`[Scheduler] ${result.errors.length} renewal error(s)`);
        } catch (error: unknown) {
          console.error('[Scheduler] Certificate renewal error:', error instanceof Error ? error.message : String(error));
        }
      });
      console.log(`Scheduler: Certificate renewal scheduled (${wantCert.cron})`);
    } else {
      console.log('Scheduler: Certificate renewal disabled');
    }
    currentCertSchedule = wantCert;
  }

  // Split-DNS S4: local-resolution surveillance
  applyLocalDnsMonitorSchedule(s);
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
  if (certRenewalTask) {
    certRenewalTask.stop();
    certRenewalTask = null;
  }
  if (containerUpdateTask) {
    containerUpdateTask.stop();
    containerUpdateTask = null;
  }
  stopLocalDnsMonitor();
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
    certRenewal: {
      running: certRenewalTask !== null,
      enabled: settings.certRenewalEnabled,
      schedule: settings.certRenewalSchedule,
      renewDaysBefore: settings.certRenewalDaysBefore,
      description: `Auto-renew certificates ${settings.certRenewalDaysBefore} days before expiration`
    },
    containerUpdate: {
      running: containerUpdateTask !== null,
      enabled: containerUpdateConfig?.enabled || false,
      schedule: currentContainerUpdateSchedule || containerUpdateConfig?.checkSchedule || '0 */6 * * *',
      autoUpdate: containerUpdateConfig?.autoUpdate || false,
      lastCheckAt: containerUpdateConfig?.lastCheckAt || null,
      description: 'Check and optionally auto-update container images'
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
export async function triggerLocalDnsCheck(): Promise<Awaited<ReturnType<typeof runLocalDnsMonitor>>> {
  return runLocalDnsMonitor();
}

/**
 * Manually trigger a full snapshot (equivalent to the nightly scheduled one).
 */
export async function triggerBackup(userId: string | null = null): Promise<Awaited<ReturnType<typeof snapshotService.create>>> {
  return snapshotService.create({ level: 'full', source: 'manual', createdBy: userId });
}

/**
 * Manually trigger certificate renewal check
 */
export async function triggerCertRenewalCheck(): Promise<Awaited<ReturnType<typeof checkAndRenewCertificates>>> {
  return checkAndRenewCertificates();
}

export default {
  initScheduler,
  stopScheduler,
  getSchedulerStatus,
  triggerBackup,
  triggerCertRenewalCheck,
  triggerLocalDnsCheck,
  getCertificatesExpiringSoon,
  reloadContainerUpdateTask
};
