// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — what the API still does around certificates, the engine being in the cert-manager:
 *  - follow what it stored: a CENTRAL certificate issued or renewed → the Dispatchers terminating
 *    CENTRAL domains regenerate (Docker and the config generation live in the API) and the agent of
 *    its consumer gets it (the agent channel lives in the API — lot 6b's certificateStored hook);
 *  - watch it: needed (issuer on, or a Master in files mode) but silent → loud alert, once per outage.
 * No issuance, no renewal, no /certs write here. At start nothing is replayed: an agent receives its
 * whole desired config on connect and the start-up reconcile regenerates the Dispatchers.
 */
import prisma from '../../config/database.js';
import { certAgentHooks } from '../../eeRegistry.js';
import { issuerEnabled } from '../certSocle/certDirectory.js';
import { refreshDispatcherTls } from '../traefik/dispatcherTls/refresh.js';
import { notifyCertificateRenewalFailed } from '../notification/eventNotifiers.js';
import { certManagerState } from './certJobs.js';

export const FOLLOW_MS = 30_000;
let since = new Date();
let outage = false;
let timer: ReturnType<typeof setInterval> | null = null;

/** Certificates stored since the last pass → Dispatchers and agents follow. */
export async function followStored(): Promise<number> {
  const changed = await prisma.issuedCertificate.findMany({ where: { custody: 'CENTRAL', updatedAt: { gt: since } }, select: { consumerId: true, updatedAt: true } });
  if (!changed.length) return 0;
  since = new Date(Math.max(...changed.map((c) => c.updatedAt.getTime())));
  await refreshDispatcherTls().catch((e) => console.error('[CertFollower] Dispatcher refresh failed:', (e as Error).message));
  for (const consumerId of new Set(changed.map((c) => c.consumerId).filter((c): c is string => !!c))) {
    await certAgentHooks()?.certificateStored(consumerId).catch((e) => console.error('[CertFollower] agent push failed:', (e as Error).message));
  }
  return changed.length;
}

/** Needed but not beating → alert (log + notification), once until it beats again. Returns whether it is down while needed. */
export async function watchCertManager(): Promise<boolean> {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true } });
  const needed = issuerEnabled() || s?.masterTlsSource === 'CD_FILES';
  const { alive } = await certManagerState();
  if (!needed || alive) { if (outage) console.log('[CertFollower] the cert-manager beats again'); outage = false; return false; }
  if (!outage) {
    const message = 'the cert-manager container (cd-certs) is not running: no certificate is issued or renewed — check `docker logs cd-certs`';
    console.error(`[CertFollower] !!! ${message}`);
    await notifyCertificateRenewalFailed('every certificate CentralDispatch issues', message).catch((e) => console.error('[CertFollower] alert notification failed:', (e as Error).message));
  }
  outage = true;
  return true;
}

export function startCertFollower(): void {
  if (timer) return;
  since = new Date();
  timer = setInterval(() => {
    followStored().then(watchCertManager).catch((e) => console.error('[CertFollower] pass failed:', (e as Error).message));
  }, FOLLOW_MS);
  console.log('Scheduler: certificate engine in the cert-manager container — the API follows it (no renewal here)');
}

export function stopCertFollower(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
