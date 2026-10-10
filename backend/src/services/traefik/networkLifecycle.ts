// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A2-NETLIFE — lifecycle of the control networks the app OWNS (cd-ctrl-*).
 *
 * The app creates/attaches/detaches/removes cd-ctrl-* around instance create and
 * delete. It NEVER touches external networks (cd-ext-*, e.g. NetBird) — those are
 * consumed only (attached at deploy with allowMissing, never created/removed).
 *
 * The Master is attached/detached HOT (docker network connect/disconnect) — it is
 * NEVER recreated here (that would be a full-prod micro-outage + a cert risk on
 * every dispatcher add). Persistence across a legitimate Master recreation is by
 * construction: its cd-ctrl set is derived from its child instances.
 */
import prisma from '../../config/database.js';
import {
  controlNetworkName, ensureControlNetwork, connectContainerToNetwork,
  disconnectContainerFromNetwork, removeNetworkIfExists, listNetworkContainerNames,
} from './dockerClient.js';
import { errorPagesContainerName } from './errorPagesConfig.js';
import { removeErrorPages } from './errorPagesContainer.js';
import { masterHaHooks } from '../../eeRegistry.js';

export interface LifecycleInstance {
  id: string;
  role: string;
  containerName: string;
  parentId: string | null;
}

/**
 * PURE — containers on a cd-ctrl other than the Master. The cd-ctrl is safe to
 * remove only when this is empty (the Master itself is expected + detached first).
 */
export function nonMasterMembers(members: string[], masterContainerName: string | null): string[] {
  // the Master's error-page container rides along with it on every cd-ctrl (errorPagesContainer.ts),
  // and so do its HA replicas (ee/masterHa)
  const errors = masterContainerName ? errorPagesContainerName(masterContainerName) : null;
  return members.filter(name => name !== masterContainerName && name !== errors && !(masterContainerName && masterHaHooks()?.isReplicaOf(masterContainerName, name)));
}

/**
 * On (re)deploy: provision the app-owned cd-ctrl networks. For a DISPATCHER,
 * create its cd-ctrl (idempotent) and hot-attach the Master (no recreation). For
 * a MASTER, ensure each child's cd-ctrl exists (it multi-homes onto them). Runs
 * BEFORE the preflight so a brand-new dispatcher "just works".
 */
export async function provisionInstanceNetworks(instance: LifecycleInstance): Promise<void> {
  if (instance.role === 'MASTER') {
    const children = await prisma.traefikInstance.findMany({
      where: { parentId: instance.id }, select: { containerName: true },
    });
    for (const c of children) await ensureControlNetwork(controlNetworkName(c.containerName));
    return;
  }

  // DISPATCHER (or standalone): its own cd-ctrl.
  const net = controlNetworkName(instance.containerName);
  await ensureControlNetwork(net); // create-if-absent, bridge, NON-internal
  if (instance.parentId) {
    const parent = await prisma.traefikInstance.findUnique({
      where: { id: instance.parentId }, select: { containerName: true },
    });
    if (parent) {
      await connectContainerToNetwork(net, parent.containerName); // hot-attach Master, idempotent
      await masterHaHooks()?.attachReplicas(net, parent.containerName); // ee Master HA: and its replicas
    }
  }
}

/**
 * On delete: tear down the dispatcher's app-owned cd-ctrl. Detach the Master (hot)
 * then remove the network — but ONLY if no container other than the Master remains
 * on it (else leave it and warn: manual cleanup). ORDER: detach the Master BEFORE
 * `network rm` (Docker refuses to remove a network in use). Idempotent; never
 * touches cd-ext-*. Best-effort: callers should not let a cleanup failure block
 * the DB deletion.
 */
export async function teardownInstanceNetwork(instance: LifecycleInstance): Promise<void> {
  if (instance.role === 'MASTER') { await removeErrorPages(instance.containerName); await masterHaHooks()?.teardown(instance.containerName); return; } // + cd-err; ee Master HA: replicas, edge
  if (instance.role !== 'DISPATCHER') return; // a Master owns no cd-ctrl of its own

  const net = controlNetworkName(instance.containerName);
  const members = await listNetworkContainerNames(net);
  if (members.length === 0) {
    await removeNetworkIfExists(net); // empty/orphan network → drop it (idempotent)
    return;
  }

  let masterName: string | null = null;
  if (instance.parentId) {
    const parent = await prisma.traefikInstance.findUnique({
      where: { id: instance.parentId }, select: { containerName: true },
    });
    masterName = parent?.containerName ?? null;
  }

  const remaining = nonMasterMembers(members, masterName);
  if (remaining.length > 0) {
    console.warn(`[A2-NETLIFE] ${net} still has non-Master container(s): ${remaining.join(', ')} — leaving network in place for manual cleanup`);
    return;
  }

  // Only the Master (if any, with its error-page container) is left → detach them, then remove the network.
  if (masterName) {
    await disconnectContainerFromNetwork(net, masterName);
    await disconnectContainerFromNetwork(net, errorPagesContainerName(masterName));
    await masterHaHooks()?.detachReplicas(net, masterName);
  }
  await removeNetworkIfExists(net);
  console.log(`[A2-NETLIFE] removed control network ${net} (Master detached)`);
}
