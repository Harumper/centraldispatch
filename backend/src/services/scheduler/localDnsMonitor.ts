// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S4 — continuous surveillance of the local-resolution setup.
 *
 * For every localZone domain (a Technitium zone exists, S2) the job re-runs the
 * S1 blocker check (TXT on the parent label + no public cascade of a random
 * probe) and Technitium's health, persists a per-domain status, and notifies
 * ONCE per transition into a failure state (the persisted status is the dedup
 * key, so it survives restarts and two failing runs yield one notification).
 * A domain that is no longer local is un-monitored (status reset to null).
 */
import cron from 'node-cron';
import prisma from '../../config/database.js';
import dnsService from '../dnsService.js';
import { localZoneNames } from '../dns/localZoneMarker.js';
import { checkBlocker, type BlockerCheckResult } from '../dns/blockerCheck.js';
import { nodeResolverPort } from '../acme/authoritativeResolver.js';
import { notifyLocalDnsBlockerMissing, notifyLocalDnsLeak, notifyLocalDnsDown } from '../notificationService.js';
import type { LocalCheckStatus } from '@prisma/client';

export interface LocalDnsMonitorDeps {
  /** Technitium zone names, lower-cased (stale list on error: never un-monitor on a hiccup). */
  zones: () => Promise<Set<string>>;
  dnsStatus: () => Promise<{ online: boolean; error?: string }>;
  check: (name: string) => Promise<BlockerCheckResult>;
  /** `.lan`-style names have no public parent zone: the blocker does not apply. */
  isLocalSuffix: (name: string) => boolean;
  now: () => Date;
}

export const defaultLocalDnsMonitorDeps: LocalDnsMonitorDeps = {
  zones: () => localZoneNames({ staleOnError: true }),
  dnsStatus: () => dnsService.getStatus(),
  check: (name) => checkBlocker(name, { resolver: nodeResolverPort() }),
  isLocalSuffix: (name) => dnsService.isLocalDomain(name),
  now: () => new Date(),
};

export interface LocalDnsMonitorRun {
  checked: number;
  statuses: Record<string, LocalCheckStatus>;
  /** Domain names for which a notification was emitted during this run. */
  notified: string[];
}

const FAILURES: ReadonlySet<LocalCheckStatus> = new Set<LocalCheckStatus>(['TXT_MISSING', 'CASCADE_LEAK', 'DNS_DOWN']);

/** Map an S1 check to a status. A leak is the actual damage and wins over a missing TXT. */
export function classifyBlocker(r: BlockerCheckResult): LocalCheckStatus {
  if (r.cascadeAuthoritative === 'leaks' || r.cascadePublic.some(p => p.result === 'leaks')) return 'CASCADE_LEAK';
  if (r.txtPresent) return 'OK';
  if (r.warning?.startsWith('authoritative lookup failed')) return 'ERROR';
  return 'TXT_MISSING';
}

/** Apex or local-suffix names have no parent wildcard to block: only Technitium health matters. */
function blockerApplies(name: string, deps: LocalDnsMonitorDeps): boolean {
  return !deps.isLocalSuffix(name) && name.split('.').length >= 3;
}

async function statusFor(name: string, deps: LocalDnsMonitorDeps): Promise<{ status: LocalCheckStatus; result: BlockerCheckResult | null }> {
  if (!blockerApplies(name, deps)) return { status: 'OK', result: null };
  try {
    const result = await deps.check(name);
    return { status: classifyBlocker(result), result };
  } catch (error) {
    console.warn(`[LocalDnsMonitor] check failed for ${name}:`, error instanceof Error ? error.message : String(error));
    return { status: 'ERROR', result: null };
  }
}

async function notifyTransition(name: string, status: LocalCheckStatus, result: BlockerCheckResult | null): Promise<void> {
  try {
    if (status === 'TXT_MISSING') await notifyLocalDnsBlockerMissing(name, result?.label ?? name.split('.')[0], result?.parentZone ?? '', result?.expectedTxt ?? '');
    if (status === 'CASCADE_LEAK') {
      const resolvers = (result?.cascadePublic ?? []).filter(p => p.result === 'leaks').map(p => p.resolver);
      await notifyLocalDnsLeak(name, result?.probeName ?? `*.${name}`, resolvers.length > 0 ? resolvers : ['authoritative']);
    }
  } catch (error) {
    console.error(`[LocalDnsMonitor] notification failed for ${name}:`, error instanceof Error ? error.message : String(error));
  }
}

export async function runLocalDnsMonitor(deps: LocalDnsMonitorDeps = defaultLocalDnsMonitorDeps): Promise<LocalDnsMonitorRun> {
  const zones = await deps.zones();
  const domains = await prisma.domain.findMany({ select: { id: true, name: true, localCheckStatus: true } });
  const run: LocalDnsMonitorRun = { checked: 0, statuses: {}, notified: [] };

  // No longer resolved locally → not monitored any more
  for (const d of domains.filter(d => !zones.has(d.name.toLowerCase()) && d.localCheckStatus !== null)) {
    await prisma.domain.update({ where: { id: d.id }, data: { localCheckStatus: null, localCheckedAt: null } });
  }

  const local = domains.filter(d => zones.has(d.name.toLowerCase()));
  if (local.length === 0) return run;

  const dns = await deps.dnsStatus();
  const nowDown: string[] = [];
  for (const d of local) {
    const { status, result } = dns.online ? await statusFor(d.name, deps) : { status: 'DNS_DOWN' as LocalCheckStatus, result: null };
    await prisma.domain.update({ where: { id: d.id }, data: { localCheckStatus: status, localCheckedAt: deps.now() } });
    run.checked += 1;
    run.statuses[d.name] = status;
    if (status === d.localCheckStatus || !FAILURES.has(status)) continue;
    run.notified.push(d.name);
    if (status === 'DNS_DOWN') nowDown.push(d.name);
    else await notifyTransition(d.name, status, result);
  }
  if (nowDown.length > 0) {
    // One aggregated notification for the outage, not one per domain
    await notifyLocalDnsDown(nowDown, dns.error ?? null).catch(err => console.error('[LocalDnsMonitor] DNS down notification failed:', (err as Error).message));
  }
  console.log(`[LocalDnsMonitor] ${run.checked} local domain(s) checked, ${run.notified.length} transition(s) notified`);
  return run;
}

// --- schedule (driven by AppSettings, applied by schedulerService) ---

let task: ReturnType<typeof cron.schedule> | null = null;
let current: { enabled: boolean; cron: string } | null = null;

export function applyLocalDnsMonitorSchedule(s: { localDnsCheckEnabled: boolean; localDnsCheckSchedule: string }): void {
  const want = { enabled: s.localDnsCheckEnabled, cron: s.localDnsCheckSchedule };
  if (current && current.enabled === want.enabled && current.cron === want.cron) return;
  stopLocalDnsMonitor();
  if (want.enabled && cron.validate(want.cron)) {
    task = cron.schedule(want.cron, async () => {
      try {
        await runLocalDnsMonitor();
      } catch (error) {
        console.error('[Scheduler] Local DNS check error:', error instanceof Error ? error.message : String(error));
      }
    });
    console.log(`Scheduler: Local DNS check scheduled (${want.cron})`);
  } else {
    console.log(want.enabled ? `Scheduler: Local DNS check disabled (invalid cron "${want.cron}")` : 'Scheduler: Local DNS check disabled');
  }
  current = want;
}

export function stopLocalDnsMonitor(): void {
  if (task) { task.stop(); task = null; }
}

export function isLocalDnsMonitorRunning(): boolean {
  return task !== null;
}
