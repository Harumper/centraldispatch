// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA — the touch points the core calls (no-ops with HA off):
 *  - `withHaPorts`: a Master behind the edge publishes NO public host port (only replica 1 keeps
 *    its metrics port, for CD's scraping) — the edge holds them;
 *  - `reconcileMasterHa`: after a Master (re)deploy and at API start — replicas present, edge up
 *    with the right config (reload on change);
 *  - `attachReplicas` / `detachReplicas` / `teardownMasterHa`: a dispatcher network reaches every
 *    replica; a deleted Master takes its replicas, edge and edge network with it.
 * The Docker-side modules are loaded LAZILY (only once HA is in play): the core does not depend on
 * them at load time — which also keeps the module movable to ee/ without a refactor.
 */
import prisma from '../../config/database.js';
import { haActive, publicEntryPoints, type HaSettings } from './haTopology.js';

const loadSettings = () => prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } });

export function withHaPorts<T extends { role: string }>(instance: T, settings: HaSettings | null | undefined): T & { haFronted?: boolean } {
  return instance.role === 'MASTER' && haActive(settings) ? { ...instance, haFronted: true } : instance;
}

export async function reconcileMasterHa(master: { id: string; containerName: string }): Promise<void> {
  try {
    const { repairReplicas } = await import('./haRepair.js'); // lot C4 (the Master itself: repairMaster, called first by the start-up reconcile)
    const settings = await loadSettings();
    if (!haActive(settings)) return;
    const inst = await prisma.traefikInstance.findUnique({ where: { id: master.id }, include: { entryPoints: true } });
    if (!inst) return;
    const { ensureReplicas } = await import('./replicas.js');
    const { ensureEdge } = await import('./edge.js');
    const replicas = await ensureReplicas(master.containerName, settings!.masterReplicas);
    await ensureEdge(master.containerName, publicEntryPoints(inst), replicas);
    for (const r of await repairReplicas(master.containerName, replicas)) console.warn(`[MasterHA] repaired: ${r}`); // lot C4
  } catch (error) {
    console.error(`[MasterHA] ${master.containerName}: not reconciled:`, (error as Error).message);
  }
}

async function replicasOf(master: string): Promise<string[]> {
  if (!haActive(await loadSettings().catch(() => null))) return [];
  return (await import('./replicas.js')).existingReplicas(master).catch(() => [] as string[]);
}

export async function attachReplicas(network: string, master: string): Promise<void> {
  const replicas = await replicasOf(master);
  if (!replicas.length) return;
  const { connectContainerToNetwork } = await import('../../services/traefik/dockerClient.js');
  for (const r of replicas) await connectContainerToNetwork(network, r, { allowMissing: true });
}

export async function detachReplicas(network: string, master: string): Promise<void> {
  const replicas = await replicasOf(master);
  if (!replicas.length) return;
  const { disconnectContainerFromNetwork } = await import('../../services/traefik/dockerClient.js');
  for (const r of replicas) await disconnectContainerFromNetwork(network, r);
}

/** A deleted Master: whatever HA left behind goes (checked even with HA off — leftovers of a disable). */
export async function teardownMasterHa(master: string): Promise<void> {
  const { existingReplicas, removeReplica } = await import('./replicas.js');
  const { removeEdge, removeEdgeNetwork } = await import('./edge.js');
  for (const r of await existingReplicas(master).catch(() => [] as string[])) await removeReplica(r, undefined, master);
  await removeEdge(master).catch(() => {});
  await removeEdgeNetwork(master).catch(() => {});
}
