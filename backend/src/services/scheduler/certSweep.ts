// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas Lot 4 — scheduled TLS certificate sweep.
 *
 * The only state the canvas could not show was what is REALLY served on :443: a
 * certificate about to expire, Traefik's self-signed DEFAULT certificate (no cert was
 * ever obtained — e.g. a domain without route), or a staging-CA certificate. This job
 * probes one representative host per Let's Encrypt domain (apex, or the first enabled
 * route), persists issuer / notAfter / status on the Domain row, and notifies ONCE per
 * transition into EXPIRING or DEFAULT_CERT (the persisted status is the dedup key, as in
 * the split-DNS monitor). A host that does not answer records UNREACHABLE (Track 1 lot 3: an
 * outage, not a certificate problem — no alert), a TLS failure ERROR; neither blocks the rest.
 */
import cron from 'node-cron';
import prisma from '../../config/database.js';
import { probeCertificate, type CertProbe } from '../certificates/tlsProbe.js';
import { notifyCertificateExpiring, notifyCertificateDefaultServed } from '../notificationService.js';
import type { CertCheckStatus } from '@prisma/client';

export const DEFAULT_CERT_WARN_DAYS = 14;
const SWEEP_CONCURRENCY = 4;

export function isDefaultCert(p: Pick<CertProbe, 'subject' | 'issuer'>): boolean {
  return /TRAEFIK DEFAULT CERT/i.test(`${p.subject ?? ''} ${p.issuer ?? ''}`);
}
export function isStagingIssuer(issuer: string | undefined): boolean {
  return !!issuer && /staging/i.test(issuer);
}

/**
 * Track 1 lot 3 — the host did not answer at all (no DNS answer, nothing listening, no route, timed
 * out): an availability problem, NOT a certificate one. Read from the probe's error, the probe itself
 * untouched. A connection reset or a TLS alert means something answered — that stays ERROR.
 */
const UNREACHABLE_RE = /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out/i;
export function isUnreachable(p: Pick<CertProbe, 'ok' | 'error'>): boolean {
  return !p.ok && UNREACHABLE_RE.test(p.error ?? '');
}

/** Pure classification of a probe (warnDays = certExpiryWarnDays). */
export function classifyCert(p: CertProbe, warnDays: number): CertCheckStatus {
  if (!p.ok) return isUnreachable(p) ? 'UNREACHABLE' : 'ERROR';
  if (isDefaultCert(p)) return 'DEFAULT_CERT';
  if (isStagingIssuer(p.issuer)) return 'STAGING';
  if (p.daysRemaining !== undefined && p.daysRemaining <= warnDays) return 'EXPIRING';
  return 'OK';
}

export interface SweepDomain { id: string; name: string; certCheckStatus: CertCheckStatus | null; certNotAfter?: Date | null; routes: Array<{ subdomain: string }> }

/** Host Traefik should answer on: apex when a root route exists or no route, else the first enabled route. */
export function hostForDomain(d: Pick<SweepDomain, 'name' | 'routes'>): string {
  const route = d.routes.find(r => r.subdomain && r.subdomain !== '@' && !r.subdomain.startsWith('*'));
  const hasRoot = d.routes.some(r => r.subdomain === '@');
  if (hasRoot || !route) return d.name;
  return `${route.subdomain}.${d.name}`;
}

export interface CertSweepDeps {
  probe: (hostname: string) => Promise<CertProbe>;
  warnDays: () => Promise<number>;
  now: () => Date;
}
export const defaultCertSweepDeps: CertSweepDeps = {
  probe: (hostname) => probeCertificate(hostname),
  warnDays: async () => (await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { certExpiryWarnDays: true } }))?.certExpiryWarnDays ?? DEFAULT_CERT_WARN_DAYS,
  now: () => new Date(),
};

export interface CertSweepRun { checked: number; statuses: Record<string, CertCheckStatus>; notified: string[] }
const NOTIFIED: ReadonlySet<CertCheckStatus> = new Set<CertCheckStatus>(['EXPIRING', 'DEFAULT_CERT']);

/**
 * Notify once per transition INTO a certificate problem. A host that was down and comes back serving
 * the very certificate it served before (same notAfter) is no new transition: it was notified then —
 * an outage never re-sends "certificate problem" alerts. An unreachable host itself notifies nothing.
 */
export function shouldNotify(prev: Pick<SweepDomain, 'certCheckStatus' | 'certNotAfter'>, status: CertCheckStatus, probeNotAfter: Date | null): boolean {
  if (status === prev.certCheckStatus || !NOTIFIED.has(status)) return false;
  if (prev.certCheckStatus === 'UNREACHABLE' && prev.certNotAfter && probeNotAfter && prev.certNotAfter.getTime() === probeNotAfter.getTime()) return false;
  return true;
}

export async function runCertSweep(deps: CertSweepDeps = defaultCertSweepDeps): Promise<CertSweepRun> {
  const warnDays = await deps.warnDays();
  // Only domains that expect a Let's Encrypt certificate AND are served by an instance.
  const domains = await prisma.domain.findMany({
    where: { certificateType: 'LETSENCRYPT', traefikId: { not: null } },
    select: { id: true, name: true, certCheckStatus: true, certNotAfter: true, routes: { where: { enabled: true }, select: { subdomain: true } } },
  }) as SweepDomain[];
  const run: CertSweepRun = { checked: 0, statuses: {}, notified: [] };
  for (let i = 0; i < domains.length; i += SWEEP_CONCURRENCY) {
    await Promise.all(domains.slice(i, i + SWEEP_CONCURRENCY).map(d => sweepOne(d, warnDays, deps, run)));
  }
  console.log(`[CertSweep] ${run.checked} domain(s) probed, ${run.notified.length} transition(s) notified`);
  return run;
}

/**
 * Certificates top refonte lot 2 — the sweep, then WHEN it finished (AppSettings.certCheckLastRunAt, shown in
 * Settings → Certificates → Surveillance). The probe sweep itself (runCertSweep) is untouched; a sweep that
 * throws records nothing; a failure to record is logged, never turned into a failed sweep.
 */
export async function runRecordedCertSweep(deps: CertSweepDeps = defaultCertSweepDeps): Promise<CertSweepRun> {
  const run = await runCertSweep(deps);
  await prisma.appSettings.update({ where: { id: 'default' }, data: { certCheckLastRunAt: deps.now() } })
    .catch((err: Error) => console.error('[CertSweep] last-run time not recorded:', err.message));
  return run;
}

async function sweepOne(d: SweepDomain, warnDays: number, deps: CertSweepDeps, run: CertSweepRun): Promise<void> {
  const host = hostForDomain(d);
  let probe: CertProbe;
  try { probe = await deps.probe(host); } catch (err) { probe = { ok: false, hostname: host, error: (err as Error).message }; }
  const status = classifyCert(probe, warnDays);
  try {
    await prisma.domain.update({
      where: { id: d.id },
      // UNREACHABLE: nothing was learnt about the certificate — keep the last one seen (issuer, notAfter).
      data: status === 'UNREACHABLE'
        ? { certCheckStatus: status, certCheckedAt: deps.now(), certHost: host, certError: probe.error ?? null }
        : {
          certCheckStatus: status, certCheckedAt: deps.now(), certHost: host,
          certIssuer: probe.issuer ?? null, certNotAfter: probe.validTo ? new Date(probe.validTo) : null, certError: probe.error ?? null,
        },
    });
  } catch (err) {
    console.error(`[CertSweep] persist failed for ${d.name}:`, (err as Error).message);
    return;
  }
  run.checked += 1;
  run.statuses[d.name] = status;
  if (!shouldNotify(d, status, probe.validTo ? new Date(probe.validTo) : null)) return;
  run.notified.push(d.name);
  try {
    if (status === 'DEFAULT_CERT') await notifyCertificateDefaultServed(d.name, host);
    else if (probe.validTo) await notifyCertificateExpiring(d.name, new Date(probe.validTo));
  } catch (err) {
    console.error(`[CertSweep] notification failed for ${d.name}:`, (err as Error).message);
  }
}

// --- schedule (driven by AppSettings, applied by schedulerService) ---
let task: ReturnType<typeof cron.schedule> | null = null;
let current: { enabled: boolean; cron: string } | null = null;

export function applyCertSweepSchedule(s: { certCheckEnabled: boolean; certCheckSchedule: string }): void {
  const want = { enabled: s.certCheckEnabled, cron: s.certCheckSchedule };
  if (current && current.enabled === want.enabled && current.cron === want.cron) return;
  stopCertSweep();
  if (want.enabled && cron.validate(want.cron)) {
    task = cron.schedule(want.cron, async () => {
      try { await runRecordedCertSweep(); } catch (error) { console.error('[Scheduler] Certificate sweep error:', error instanceof Error ? error.message : String(error)); }
    });
    console.log(`Scheduler: Certificate sweep scheduled (${want.cron})`);
  } else {
    console.log(want.enabled ? `Scheduler: Certificate sweep disabled (invalid cron "${want.cron}")` : 'Scheduler: Certificate sweep disabled');
  }
  current = want;
}
export function stopCertSweep(): void { if (task) { task.stop(); task = null; } }
export function isCertSweepRunning(): boolean { return task !== null; }
