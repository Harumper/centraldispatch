// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the cert-manager process (CD_ROLE=cert-manager, the API's own image, one container: the
 * single renewer). It runs the certificate engine the API no longer runs: the scheduled renewal and
 * missing-certificates runs, the jobs the API writes, HTTP-01, the Masters' /certs and tls.yml.
 * Inert while the issuer is off: no schedule, no issuance — it only keeps the Masters' files in line
 * with the mode in effect (a rollback must complete), beats, and alerts on files mode without issuer.
 * Restarting it alone never touches what the Masters serve (their files stay on disk).
 */
import http from 'node:http';
import prisma from '../config/database.js';
import { CERT_MANAGER_PORT, isCertManager } from '../services/certManager/role.js';
import { JOB_POLL_MS } from '../services/certManager/certJobs.js';
import { drainJobs, failInterrupted } from '../services/certManager/jobRunner.js';
import { certHealth, type CertHealth } from '../services/certManager/health.js';
import { syncAllMasterTls } from '../services/certSocle/master/masterTls.js';
import { issuerEnabled } from '../services/certSocle/certDirectory.js';
import { applyCertRenewalSchedule, startFilesModeAlert, stopCertRenewal } from '../services/scheduler/certRenewalTask.js';
import { createCertManagerHandler } from './server.js';

export const BEAT_MS = 30_000;
export const RECONCILE_MS = 60_000;
let last: (CertHealth & { status: string; startedAt: Date; beatAt: Date }) | null = null;
let lastLine = '';

const line = (h: CertHealth) => `${h.managed} managed (${h.valid} valid), next expiry ${h.nextExpiry ? `${h.nextExpiry.names} ${h.nextExpiry.notAfter.toISOString()}` : '—'}, ${h.failing.length} failing, ${h.pendingJobs} job(s) queued`;

async function beat(startedAt: Date): Promise<void> {
  const h = await certHealth();
  const beatAt = new Date();
  const summary = JSON.parse(JSON.stringify(h));
  await prisma.certManagerState.upsert({ where: { id: 'default' }, create: { id: 'default', startedAt, beatAt, active: h.issuer, version: process.env.APP_VERSION ?? null, summary }, update: { startedAt, beatAt, active: h.issuer, version: process.env.APP_VERSION ?? null, summary } });
  last = { ...h, status: h.issuer ? 'active' : 'inert', startedAt, beatAt };
  const l = line(h);
  if (l !== lastLine) { console.log(`[CertManager] ${l}`); lastLine = l; } // on change only: readable logs
}

/** Run `fn` every `ms`, never overlapping itself, never throwing. */
function every(ms: number, name: string, fn: () => Promise<unknown>) {
  let busy = false;
  return setInterval(() => {
    if (busy) return;
    busy = true;
    fn().catch((e) => console.error(`[CertManager] ${name} failed:`, (e as Error).message)).finally(() => { busy = false; });
  }, ms);
}

export async function startCertManager(): Promise<http.Server> {
  if (!isCertManager()) throw new Error('CD_ROLE=cert-manager expected');
  const startedAt = new Date();
  console.log(`[CertManager] starting — ${issuerEnabled() ? 'ACTIVE (issuer on): the single renewer' : 'INERT (issuer off): no schedule, no issuance'}`);
  const interrupted = await failInterrupted();
  if (interrupted) console.warn(`[CertManager] ${interrupted} job(s) interrupted by the last stop marked FAILED`);
  const server = http.createServer(createCertManagerHandler(() => last));
  await new Promise<void>((resolve) => server.listen(CERT_MANAGER_PORT, '0.0.0.0', resolve));
  await beat(startedAt).catch((e) => console.error('[CertManager] first heartbeat failed:', (e as Error).message));
  const timers = [
    every(BEAT_MS, 'heartbeat', () => beat(startedAt)),
    every(JOB_POLL_MS, 'job run', drainJobs),
    every(RECONCILE_MS, 'TLS reconcile', syncAllMasterTls),
  ];
  await startFilesModeAlert().catch((e) => console.error('[CertManager] files-mode check failed:', (e as Error).message));
  applyCertRenewalSchedule(); // issuer off → nothing scheduled
  const stop = () => { timers.forEach(clearInterval); stopCertRenewal(); server.close(); void prisma.$disconnect().finally(() => process.exit(0)); };
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
  console.log(`[CertManager] listening on :${CERT_MANAGER_PORT} (HTTP-01, /health)`);
  return server;
}

if (process.argv[1] && /certManager[\\/]main\.(ts|js)$/.test(process.argv[1])) {
  startCertManager().catch((e) => { console.error('[CertManager] failed to start:', (e as Error).message); process.exit(1); });
}
