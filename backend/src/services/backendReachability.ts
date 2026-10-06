// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Backend host reachability (B3).
 *
 * `checkHost` is the host-level probe (DNS resolve + opportunistic TCP SYN on
 * :80) shared by the manual "Check now" route and the periodic sweep below.
 * Before B3 only the manual route ran it, so "Last checked" read "Never" on
 * every backend nobody had clicked, while `reachable` (default true) showed a
 * green "Reachable" that had never been verified. The sweep persists
 * reachable / lastCheckedAt / lastError for every backend every 5 minutes.
 */
import net from 'net';
import { promises as dns } from 'dns';
import prisma from '../config/database.js';

export const BACKEND_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const SWEEP_CONCURRENCY = 5;

export interface HostCheckResult { reachable: boolean; error?: string }

export async function checkHost(host: string): Promise<HostCheckResult> {
  try {
    // DNS resolve first (works for both IPs and hostnames)
    await dns.lookup(host);
  } catch (err) {
    return { reachable: false, error: `DNS lookup failed: ${(err as Error).message}` };
  }
  // Opportunistic TCP probe on port 80 (best-effort; a closed port on a reachable host still counts as reachable)
  return await new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = () => { if (!done) { done = true; socket.destroy(); resolve({ reachable: true }); } };
    socket.setTimeout(2000);
    socket.once('connect', finish);
    socket.once('timeout', finish); // timeout ≠ unreachable at host level
    socket.once('error', finish);   // connection refused ≠ host down
    socket.connect(80, host);
  });
}

export interface SweepDeps { check: (host: string) => Promise<HostCheckResult>; now: () => Date }
const defaultDeps: SweepDeps = { check: checkHost, now: () => new Date() };

export interface SweepResult { checked: number; reachable: number; unreachable: number }

/** Probe every backend host and persist the outcome. Never throws; one failing probe never blocks the others. */
export async function runBackendReachabilitySweep(deps: SweepDeps = defaultDeps): Promise<SweepResult> {
  // Remote backends (VPN) are left to the VPN presence detection: checkHost would mark any IP reachable.
  const backends = await prisma.backend.findMany({ where: { meshNodeId: null }, select: { id: true, host: true } });
  const result: SweepResult = { checked: 0, reachable: 0, unreachable: 0 };
  for (let i = 0; i < backends.length; i += SWEEP_CONCURRENCY) {
    await Promise.all(backends.slice(i, i + SWEEP_CONCURRENCY).map(async (b) => {
      let outcome: HostCheckResult;
      try {
        outcome = await deps.check(b.host);
      } catch (err) {
        outcome = { reachable: false, error: (err as Error).message };
      }
      try {
        await prisma.backend.update({
          where: { id: b.id },
          data: { reachable: outcome.reachable, lastCheckedAt: deps.now(), lastError: outcome.error || null },
        });
        result.checked += 1;
        if (outcome.reachable) result.reachable += 1; else result.unreachable += 1;
      } catch (err) {
        console.error(`[BackendReachability] persist failed for ${b.host}:`, (err as Error).message);
      }
    }));
  }
  return result;
}

let sweeping = false;
let timer: ReturnType<typeof setInterval> | null = null;

/** Periodic sweep (called once from the health check scheduler start). Overlap-safe. */
export function startBackendReachabilitySweep(): void {
  if (timer) return;
  const tick = async () => {
    if (sweeping) return;
    sweeping = true;
    try {
      const r = await runBackendReachabilitySweep();
      if (r.checked > 0) console.log(`[BackendReachability] ${r.checked} host(s) checked: ${r.reachable} reachable, ${r.unreachable} unreachable`);
    } catch (err) {
      console.error('[BackendReachability] sweep failed:', (err as Error).message);
    } finally {
      sweeping = false;
    }
  };
  setTimeout(() => { void tick(); }, 15_000);
  timer = setInterval(() => { void tick(); }, BACKEND_SWEEP_INTERVAL_MS);
  console.log(`[BackendReachability] Host reachability sweep every ${BACKEND_SWEEP_INTERVAL_MS / 60_000} min`);
}

export function stopBackendReachabilitySweep(): void {
  if (timer) { clearInterval(timer); timer = null; }
}
