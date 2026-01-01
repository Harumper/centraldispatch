import cron from 'node-cron';
import { checkAllDynHosts } from './dynhostService.js';
import backupService from './backupService.js';
import prisma from '../config/database.js';
import { generateCertificate } from './certificateService.js';
import {
  checkAllUpdates,
  getUpdateConfig,
  cleanupOldLogs as cleanupContainerUpdateLogs
} from './containerUpdateService.js';
import {
  notifyBackupCompleted,
  notifyBackupFailed,
  notifyCertificateExpiring,
  notifyCertificateRenewed,
  notifyCertificateRenewalFailed
} from './notificationService.js';

let dynHostTask = null;
let backupTask = null;
let certRenewalTask = null;
let containerUpdateTask = null;
let currentContainerUpdateSchedule = null;

// Configuration
const BACKUP_ENABLED = process.env.AUTO_BACKUP_ENABLED !== 'false';
const BACKUP_SCHEDULE = process.env.AUTO_BACKUP_SCHEDULE || '0 2 * * *'; // 2 AM daily
const CERT_RENEWAL_ENABLED = process.env.CERT_RENEWAL_ENABLED !== 'false';
const CERT_RENEWAL_SCHEDULE = process.env.CERT_RENEWAL_SCHEDULE || '0 3 * * *'; // 3 AM daily
const CERT_RENEWAL_DAYS_BEFORE = parseInt(process.env.CERT_RENEWAL_DAYS_BEFORE || '30', 10);

/**
 * Check certificates expiring soon and auto-renew
 */
async function checkAndRenewCertificates() {
  const renewalThreshold = new Date(Date.now() + CERT_RENEWAL_DAYS_BEFORE * 24 * 60 * 60 * 1000);

  try {
    // Find certificates expiring within threshold
    const expiringCerts = await prisma.localCertificate.findMany({
      where: {
        expiresAt: {
          lte: renewalThreshold
        }
      },
      include: {
        domain: {
          select: { id: true, name: true, certificateType: true }
        }
      }
    });

    if (expiringCerts.length === 0) {
      return { renewed: 0, errors: [] };
    }

    console.log(`[CertRenewal] Found ${expiringCerts.length} certificate(s) expiring within ${CERT_RENEWAL_DAYS_BEFORE} days`);

    const results = {
      renewed: 0,
      errors: []
    };

    for (const cert of expiringCerts) {
      try {
        // Only renew mkcert certificates
        if (cert.domain.certificateType !== 'MKCERT') {
          // Notify about expiring non-mkcert certificates
          const daysUntilExpiry = Math.ceil((cert.expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
          if (daysUntilExpiry <= 7) {
            await notifyCertificateExpiring(cert.domain.name, cert.expiresAt);
          }
          continue;
        }

        const daysUntilExpiry = Math.ceil((cert.expiresAt - Date.now()) / (1000 * 60 * 60 * 24));
        console.log(`[CertRenewal] Renewing certificate for ${cert.domain.name} (expires in ${daysUntilExpiry} days)`);

        await generateCertificate(cert.domainId);
        results.renewed++;

        console.log(`[CertRenewal] Successfully renewed certificate for ${cert.domain.name}`);

        // Send notification
        await notifyCertificateRenewed(cert.domain.name);
      } catch (error) {
        console.error(`[CertRenewal] Failed to renew ${cert.domain.name}:`, error.message);
        results.errors.push({
          domain: cert.domain.name,
          error: error.message
        });

        // Send failure notification
        await notifyCertificateRenewalFailed(cert.domain.name, error.message);
      }
    }

    return results;
  } catch (error) {
    console.error('[CertRenewal] Error checking certificates:', error.message);
    return { renewed: 0, errors: [{ error: error.message }] };
  }
}

/**
 * Get certificates expiring soon (for status/alerts)
 */
export async function getCertificatesExpiringSoon(days = 30) {
  const threshold = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

  const certs = await prisma.localCertificate.findMany({
    where: {
      expiresAt: {
        lte: threshold
      }
    },
    include: {
      domain: {
        select: { id: true, name: true, certificateType: true }
      }
    },
    orderBy: {
      expiresAt: 'asc'
    }
  });

  return certs.map(cert => ({
    domainId: cert.domainId,
    domainName: cert.domain.name,
    expiresAt: cert.expiresAt,
    daysRemaining: Math.ceil((cert.expiresAt - Date.now()) / (1000 * 60 * 60 * 24)),
    certificateType: cert.domain.certificateType
  }));
}

/**
 * Initialize all scheduled tasks
 */
export async function initScheduler() {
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
    } catch (error) {
      console.error('DynHost scheduler error:', error);
    }
  });
  console.log('Scheduler: DynHost check every minute');

  // Automatic backup - runs daily at 2 AM
  if (BACKUP_ENABLED) {
    backupTask = cron.schedule(BACKUP_SCHEDULE, async () => {
      try {
        console.log('[Scheduler] Starting automatic backup...');
        const result = await backupService.createBackup();
        console.log(`[Scheduler] Backup completed: ${result.stats.instances} instances, ${result.stats.domains} domains, ${result.stats.routes} routes`);

        // Send notification
        await notifyBackupCompleted(result.backupDir);
      } catch (error) {
        console.error('[Scheduler] Backup error:', error.message);

        // Send failure notification
        await notifyBackupFailed(error.message);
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
      } catch (error) {
        console.error('[Scheduler] Certificate renewal error:', error.message);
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
async function initContainerUpdateTask() {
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
      } catch (error) {
        console.error('[Scheduler] Container update check error:', error.message);
      }
    });

    currentContainerUpdateSchedule = schedule;
    console.log(`Scheduler: Container update check scheduled (${schedule})`);
  } catch (error) {
    console.error('[Scheduler] Failed to initialize container update task:', error.message);
  }
}

/**
 * Reload container update task when config changes
 */
export async function reloadContainerUpdateTask() {
  console.log('[Scheduler] Reloading container update task...');
  await initContainerUpdateTask();
}

/**
 * Stop all scheduled tasks
 */
export function stopScheduler() {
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
export async function getSchedulerStatus() {
  let containerUpdateConfig = null;
  try {
    containerUpdateConfig = await getUpdateConfig();
  } catch (e) {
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
 * Manually trigger a backup
 */
export async function triggerBackup(userId = null) {
  return backupService.createBackup(userId);
}

/**
 * Manually trigger certificate renewal check
 */
export async function triggerCertRenewalCheck() {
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
