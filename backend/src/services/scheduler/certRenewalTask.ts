// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the daily renewal job. Scheduled ONLY when the issuer flag is on (off by
 * default): with it off, nothing is scheduled and the Master keeps issuing through its own ACME,
 * exactly as before. 03:17 local time — off the hour, away from the backup and update jobs.
 * Lot 2: while the Master serves CD's certificates, every 15 min the names of its perimeter that
 * no certificate covers yet (a new domain, a new HTTP-01 host) are issued — bounded, rate-limited.
 * Lot 5: the same for the CENTRAL Dispatcher-terminated domains, files mode or not.
 */
import cron from 'node-cron';
import { issuerEnabled } from '../certSocle/certDirectory.js';
import { renewDue } from '../certSocle/certRenewal.js';
import { issueMissing, CENTRAL_DISPATCHER_WHERE } from '../certSocle/certPlanner.js';
import { stagingWhereProductionExpected } from '../certSocle/directoryGuard.js';
import prisma from '../../config/database.js';
import { notifyCertificateRenewalFailed } from '../notification/eventNotifiers.js';

export const CERT_RENEWAL_CRON = '17 3 * * *';
export const CERT_MISSING_CRON = '*/15 * * * *';
let task: ReturnType<typeof cron.schedule> | null = null;
let missingTask: ReturnType<typeof cron.schedule> | null = null;
let alertTask: ReturnType<typeof cron.schedule> | null = null;

async function issueMissingIfFiles(): Promise<void> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  const filesMode = s?.masterTlsSource === 'CD_FILES';
  // lot 5: a Dispatcher terminating in CENTRAL custody needs CD's certificates whatever the Master does
  if (!filesMode && (await prisma.domain.count({ where: CENTRAL_DISPATCHER_WHERE })) === 0) return;
  const refused = await stagingWhereProductionExpected(); // lot C1: never staging certificates in production
  if (refused) { console.error(`[Certs] missing certificates NOT issued: ${refused}`); return; }
  const r = await issueMissing({ filesMode });
  if (r.missing) console.log(`[Certs] missing certificates: ${r.missing} set(s), ${r.issued.length} issued${r.errors.length ? `, errors: ${r.errors.join(' | ')}` : ''}`);
}

/**
 * Lot C1 — a Master serving CD's files (masterTlsSource = CD_FILES) with the issuer OFF: nothing
 * renews its certificates and they would expire unnoticed. Alerted loudly at start-up and every
 * day (log + the certificate-renewal-failed notification). Not a refusal to start: the API is what
 * fixes it (and the core of CentralDispatch keeps working).
 */
export async function alertFilesModeWithoutIssuer(): Promise<boolean> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  if (s?.masterTlsSource !== 'CD_FILES' || issuerEnabled()) return false;
  const message = 'the Master serves CentralDispatch\'s certificates (files mode) but the issuer is OFF (EXP02_WILDCARD_ISSUER is not 1): NOTHING renews them — turn the issuer on, or go back to TRAEFIK_ACME (certsMaster disable)';
  console.error(`[Certs] !!! ${message}`);
  await notifyCertificateRenewalFailed('every certificate served by the Master', message).catch((e) => console.error('[Certs] alert notification failed:', (e as Error).message));
  return true;
}

/** Start-up: the files-mode-without-issuer check, and its daily repeat only when it fired. */
export async function startFilesModeAlert(): Promise<void> {
  if (await alertFilesModeWithoutIssuer() && !alertTask) alertTask = cron.schedule(CERT_RENEWAL_CRON, () => { alertFilesModeWithoutIssuer().catch(() => {}); });
}

export function applyCertRenewalSchedule(enabled: boolean = issuerEnabled()): boolean {
  stopCertRenewal();
  if (!enabled) return false;
  task = cron.schedule(CERT_RENEWAL_CRON, () => {
    renewDue().catch((error) => console.error('[Certs] renewal run failed:', (error as Error).message));
  });
  missingTask = cron.schedule(CERT_MISSING_CRON, () => {
    issueMissingIfFiles().catch((error) => console.error('[Certs] missing-certificates run failed:', (error as Error).message));
  });
  console.log(`Scheduler: certificate renewal scheduled (${CERT_RENEWAL_CRON}), missing certificates (${CERT_MISSING_CRON}, files mode / central Dispatchers)`);
  return true;
}

export function stopCertRenewal(): void {
  task?.stop(); missingTask?.stop(); alertTask?.stop();
  task = null; missingTask = null; alertTask = null;
}

export const isCertRenewalScheduled = (): boolean => task !== null;
