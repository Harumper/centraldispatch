import cron from 'node-cron';
import { checkAllDynHosts } from './dynhostService.js';
import snapshotService from './snapshotService.js';
import {
  checkAllUpdates,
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
  CERT_RENEWAL_DAYS_BEFORE
} from './scheduler/certRenewal.js';

// Re-export for backward compatibility
export { getCertificatesExpiringSoon };

let dynHostTask: ReturnType<typeof cron.schedule> | null = null;
let backupTask: ReturnType<typeof cron.schedule> | null = null;
let certRenewalTask: ReturnType<typeof cron.schedule> | null = null;
let containerUpdateTask: ReturnType<typeof cron.schedule> | null = null;
let currentContainerUpdateSchedule: string | null = null;

// Configuration
const BACKUP_ENABLED: boolean = process.env.AUTO_BACKUP_ENABLED !== 'false';
const BACKUP_SCHEDULE: string = process.env.AUTO_BACKUP_SCHEDULE || '0 2 * * *'; // 2 AM daily
const CERT_RENEWAL_ENABLED: boolean = process.env.CERT_RENEWAL_ENABLED !== 'false';
const CERT_RENEWAL_SCHEDULE: string = process.env.CERT_RENEWAL_SCHEDULE || '0 3 * * *'; // 3 AM daily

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

      if (updates.length > 0) {
        console.log(`DynHost: ${updates.length} update(s) applied`);
      }
      if (errors.length > 0) {
        console.warn(`DynHost: ${errors.length} error(s)`);
      }
    } catch (error: unknown) {
      console.error('DynHost scheduler error:', error);
    }
  });
  console.log('Scheduler: DynHost check every minute');

  // Automatic backup - runs daily at 2 AM
  if (BACKUP_ENABLED) {
    backupTask = cron.schedule(BACKUP_SCHEDULE, async () => {
      try {
        console.log('[Scheduler] Starting automatic snapshot...');
        const result = await snapshotService.create({ level: 'full', source: 'scheduled' });
        console.log(`[Scheduler] Snapshot completed: ${result.stats.instances} instances, ${result.stats.domains} domains, ${result.stats.routes} routes`);

        // Send notification
        await notifyBackupCompleted(result.path);
      } catch (error: unknown) {
        console.error('[Scheduler] Backup error:', error instanceof Error ? error.message : String(error));

        // Send failure notification
        await notifyBackupFailed(error instanceof Error ? error.message : String(error));
      }
    });
    console.log(`Scheduler: Auto-backup scheduled (${BACKUP_SCHEDULE})`);
  }

  // Certificate renewal check - runs daily at 3 AM
  if (CERT_RENEWAL_ENABLED) {
    certRenewalTask = cron.schedule(CERT_RENEWAL_SCHEDULE, async () => {
      try {
        console.log('[Scheduler] Checking certificate expiration...');
        const result = await checkAndRenewCertificates();

        if (result.renewed > 0) {
          console.log(`[Scheduler] Renewed ${result.renewed} certificate(s)`);
        }
        if (result.errors.length > 0) {
          console.warn(`[Scheduler] ${result.errors.length} renewal error(s)`);
        }
      } catch (error: unknown) {
        console.error('[Scheduler] Certificate renewal error:', error instanceof Error ? error.message : String(error));
      }
    });
    console.log(`Scheduler: Certificate renewal check scheduled (${CERT_RENEWAL_SCHEDULE})`);
  }

  // Container update check - schedule loaded from database
  await initContainerUpdateTask();

  console.log('Scheduler initialized');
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
        const result = await checkAllUpdates();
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
  console.log('Scheduler stopped');
}

/**
 * Get scheduler status
 */
export async function getSchedulerStatus(): Promise<SchedulerStatus> {
  let containerUpdateConfig: Awaited<ReturnType<typeof getUpdateConfig>> | null = null;
  try {
    containerUpdateConfig = await getUpdateConfig();
  } catch (_e: unknown) {
    // Config may not exist yet
  }

  return {
    dynHost: {
      running: dynHostTask !== null,
      schedule: '* * * * *',
      description: 'DynHost IP check every minute'
    },
    backup: {
      running: backupTask !== null,
      enabled: BACKUP_ENABLED,
      schedule: BACKUP_SCHEDULE,
      description: 'Automatic configuration backup'
    },
    certRenewal: {
      running: certRenewalTask !== null,
      enabled: CERT_RENEWAL_ENABLED,
      schedule: CERT_RENEWAL_SCHEDULE,
      renewDaysBefore: CERT_RENEWAL_DAYS_BEFORE,
      description: `Auto-renew mkcert certificates ${CERT_RENEWAL_DAYS_BEFORE} days before expiration`
    },
    containerUpdate: {
      running: containerUpdateTask !== null,
      enabled: containerUpdateConfig?.enabled || false,
      schedule: currentContainerUpdateSchedule || containerUpdateConfig?.checkSchedule || '0 */6 * * *',
      autoUpdate: containerUpdateConfig?.autoUpdate || false,
      lastCheckAt: containerUpdateConfig?.lastCheckAt || null,
      description: 'Check and optionally auto-update container images'
    }
  };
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
  getCertificatesExpiringSoon,
  reloadContainerUpdateTask
};
