// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the daily renewal job. Scheduled ONLY when the issuer flag is on (off by
 * default): with it off, nothing is scheduled and the Master keeps issuing through its own ACME,
 * exactly as before. 03:17 local time — off the hour, away from the backup and update jobs.
 */
import cron from 'node-cron';
import { issuerEnabled } from '../certSocle/certDirectory.js';
import { renewDue } from '../certSocle/certRenewal.js';

export const CERT_RENEWAL_CRON = '17 3 * * *';
let task: ReturnType<typeof cron.schedule> | null = null;

export function applyCertRenewalSchedule(enabled: boolean = issuerEnabled()): boolean {
  stopCertRenewal();
  if (!enabled) return false;
  task = cron.schedule(CERT_RENEWAL_CRON, () => {
    renewDue().catch((error) => console.error('[Certs] renewal run failed:', (error as Error).message));
  });
  console.log(`Scheduler: certificate renewal scheduled (${CERT_RENEWAL_CRON})`);
  return true;
}

export function stopCertRenewal(): void {
  task?.stop();
  task = null;
}

export const isCertRenewalScheduled = (): boolean => task !== null;
