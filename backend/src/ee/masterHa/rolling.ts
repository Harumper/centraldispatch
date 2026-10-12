// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA — ROLLING recreate / update (the real gain of lot 3): one replica at a time.
 *  1. replica 1 (the Master container): drained at the edge (no new connection; current ones
 *     finish, bounded), recreated by the usual swap (rollback kept), back when /ping is healthy at
 *     the edge, then ready;
 *  2. each other replica: drained, removed, RE-CLONED from the new Master spec, healthy, ready.
 * At no moment is there zero healthy Master. With HA off: the usual single swap, unchanged.
 */
import prisma from '../../config/database.js';
import { haActive, replicaNames, serverName } from './haTopology.js';
import { setServerState, setServerAddr, waitServer } from './haAdmin.js';

export const DRAIN_TIMEOUT_MS = 15_000;
export const HEALTHY_TIMEOUT_MS = 90_000;
export const SETTLE_MS = 1_500;
type Emit = (step: string, status: 'in_progress' | 'done' | 'error', message: string) => void;

/**
 * Lot UI-4c — the rolling under way IN THIS PROCESS (the API: a recreate / update from the UI), for the
 * HA status: which Master, since when, its last step. Not persisted — a rolling run by the CLI in
 * another process is not seen here.
 */
export interface RollingState { master: string; startedAt: string; step: string }
let rolling: RollingState | null = null;
export const rollingState = (): RollingState | null => rolling;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One replica out and back, never trusting the edge's view of the OLD container: drained (current
 * sessions finish, bounded), then in maintenance (no traffic, no check) while it is recreated; back
 * only once the NEW container itself answers /ping (plus a settle delay: its dynamic config is
 * loaded), at its NEW address pushed to the edge.
 */
async function cycle(c: { socket: string; master: string; container: string }, emit: Emit, recreate: () => Promise<void>): Promise<void> {
  const { pingsInside, edgeIp } = await import('./replicas.js');
  const server = serverName(c.master, c.container);
  emit('ha', 'in_progress', `Draining ${server} at the edge`);
  await setServerState(c.socket, server, 'drain');
  await waitServer(c.socket, server, (s) => s.sessions === 0, DRAIN_TIMEOUT_MS); // bounded: long-lived streams are cut after this
  await setServerState(c.socket, server, 'maint');
  await recreate();
  emit('ha', 'in_progress', `Waiting for ${server} to answer /ping`);
  const deadline = Date.now() + HEALTHY_TIMEOUT_MS;
  while (!(await pingsInside(c.container))) {
    if (Date.now() >= deadline) throw new Error(`${server} did not answer /ping — left in maintenance at the edge`);
    await sleep(500);
  }
  await sleep(SETTLE_MS);
  const ip = await edgeIp(c.master, c.container);
  if (ip) await setServerAddr(c.socket, server, ip);
  await setServerState(c.socket, server, 'ready');
  if (!(await waitServer(c.socket, server, (s) => s.status.startsWith('UP'), HEALTHY_TIMEOUT_MS))) throw new Error(`${server} not UP at the edge`);
  emit('ha', 'done', `${server} back in the pool`);
}

/** `swap` = the usual single recreate of the Master container (swapWithRollback). */
export async function haSwap(instance: { role: string; containerName: string }, emit: Emit, swap: () => Promise<void>): Promise<void> {
  if (instance.role !== 'MASTER') return swap();
  // Unreadable settings → the historical single swap (never a half-rolled Master).
  const settings = await Promise.resolve()
    .then(() => prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } }))
    .catch(() => null);
  if (!haActive(settings)) return swap();
  const master = instance.containerName;
  const { edgeAdminSocket } = await import('./edge.js'); // lazy: Docker-side modules only once HA is in play
  const { cloneReplica, removeReplica } = await import('./replicas.js');
  const socket = edgeAdminSocket(master);
  const [, ...others] = replicaNames(master, settings!.masterReplicas);
  rolling = { master, startedAt: new Date().toISOString(), step: 'starting' };
  const tracked: Emit = (step, status, message) => { if (rolling) rolling.step = message; emit(step, status, message); };
  try {
    await cycle({ socket, master, container: master }, tracked, swap);
    for (const name of others) {
      await cycle({ socket, master, container: name }, tracked, async () => { await removeReplica(name, undefined, master); await cloneReplica(master, name); });
    }
  } finally { rolling = null; }
}
