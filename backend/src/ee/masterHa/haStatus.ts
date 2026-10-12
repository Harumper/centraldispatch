// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot UI-4c — the Master HA state, read only (what `masterHa status` prints, for the UI): active or
 * not, per Master its edge (container state, drift) and replicas (container state, the edge's view of
 * each), the standby hosts, the rolling under way in this process. Docker / HAProxy reads only — the
 * edge's admin socket is asked only while HA is active; nothing is changed.
 */
import prisma from '../../config/database.js';
import { findContainerByName } from '../../services/traefik/dockerClient.js';
import { haActive, publicEntryPoints, replicaNames, edgeName, serverName } from './haTopology.js';
import { edgeAdminSocket, edgeDrift } from './edge.js';
import { serverStats } from './haAdmin.js';
import { listStandby } from './standby/standbyService.js';
import { rollingState } from './rolling.js';
import { isOnline } from '../agent/agentRegistry.js';

const stateOf = async (name: string) => (await findContainerByName(name).catch(() => null))?.State ?? 'absent';

export async function haStatus() {
  const s = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } });
  const active = haActive(s);
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER' }, include: { entryPoints: true }, orderBy: { createdAt: 'asc' } });
  const standby = await listStandby();
  return {
    active, masterTlsSource: s?.masterTlsSource ?? 'TRAEFIK_ACME', masterReplicas: s?.masterReplicas ?? 1, edgeSubnet: s?.masterEdgeSubnet ?? null,
    rolling: rollingState(),
    masters: await Promise.all(masters.map(async (m) => ({
      id: m.id, name: m.name, containerName: m.containerName,
      edge: { name: edgeName(m.containerName), state: await stateOf(edgeName(m.containerName)), drift: active ? await edgeDrift(m.containerName, publicEntryPoints(m)).catch(() => null) : null },
      replicas: await Promise.all(replicaNames(m.containerName, active ? s!.masterReplicas : 1).map(async (name) => ({
        name, server: serverName(m.containerName, name), state: await stateOf(name),
        edge: active ? (await serverStats(edgeAdminSocket(m.containerName), serverName(m.containerName, name)).catch(() => [])).map((x) => x.status) : [],
      }))),
      standby: standby.filter((h) => h.masterId === m.id).map((h) => ({ id: h.id, name: h.name, online: isOnline(h.consumerId), revoked: !!h.consumer?.revokedAt, agentVersion: h.consumer?.agentVersion ?? null, host: h.consumer?.agentHost ?? null, lastSeenAt: h.consumer?.lastUsedAt ?? null, lastSyncAt: h.lastSyncAt, lastError: h.lastError })),
    }))),
  };
}
export type HaStatus = Awaited<ReturnType<typeof haStatus>>;
