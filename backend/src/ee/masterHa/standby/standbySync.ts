// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — the background of the standby hosts (started by the agent module, which carries the
 * channel): the mirror pass every 10 s, the cross-host overlay reconcile every 60 s for the Masters
 * that have standby hosts (an inactive swarm is reported on the standby rows, nothing changed).
 */
import prisma from '../../../config/database.js';
import { syncStandbyHosts } from './standbyService.js';
import { ensureCrossHostNetworks } from './overlay.js';

export async function reconcileOverlays(): Promise<void> {
  const masters = await prisma.traefikInstance.findMany({ where: { role: 'MASTER', standbyHosts: { some: {} } }, select: { id: true, containerName: true, children: { select: { containerName: true, wafEnabled: true, wafContainerName: true } } } });
  if (!masters.length) return;
  const settings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterReplicas: true } });
  for (const m of masters) {
    const r = await ensureCrossHostNetworks(m.containerName, settings?.masterReplicas ?? 1, m.children);
    if (r.error) await prisma.haStandbyHost.updateMany({ where: { masterId: m.id }, data: { lastError: r.error } });
  }
}

export function startStandbySync(): void {
  setInterval(() => { syncStandbyHosts().catch((e) => console.error('[MasterHa] standby mirror pass failed:', (e as Error).message)); }, 10_000).unref();
  setInterval(() => { reconcileOverlays().catch((e) => console.error('[MasterHa] overlay reconcile failed:', (e as Error).message)); }, 60_000).unref();
}
