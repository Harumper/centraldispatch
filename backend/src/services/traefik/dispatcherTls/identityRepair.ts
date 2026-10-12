// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — a Dispatcher whose broker identity was rotated under it (a changed ENCRYPTION_KEY) holds a
 * secret the broker refuses: every renewal would be a silent 401. Such a Dispatcher is recreated
 * automatically (with the identity's current secret), once per pass; a REVOKED identity is not
 * "repaired" — it is reported (certsMaster status, the consumer's last refused call).
 */
import prisma from '../../../config/database.js';
import { docker, findContainerByName } from '../dockerClient.js';
import { brokerAvailable, TERMINATED_BY_DISPATCHER_WHERE } from './termination.js';

export interface RepairDeps {
  drifted(instance: { id: string; role: string; parentId: string | null; containerName: string }): Promise<boolean>;
  recreate(instanceId: string): Promise<unknown>;
}

async function defaultDeps(): Promise<RepairDeps> {
  const { computeStaticDrift } = await import('../driftCompute.js');
  return {
    drifted: async (i) => {
      const c = await findContainerByName(i.containerName).catch(() => null);
      return !!c && (await computeStaticDrift(i, await docker.getContainer(c.Id).inspect())).reasons.includes('broker-identity');
    },
    recreate: async (id) => (await import('../../containerUpdate/updateOperations.js')).recreateInstanceWithProgress(id, (step, status, message) => console.log(`[DispatcherTls] identity recreate ${step} ${status}: ${message}`)),
  };
}

/** Recreate every broker-using Dispatcher whose identity drifted; returns their container names. */
export async function repairBrokerIdentities(injected?: RepairDeps): Promise<string[]> {
  if (!brokerAvailable()) return [];
  const dispatchers = await prisma.traefikInstance.findMany({
    where: { role: 'DISPATCHER', parentId: { not: null }, domains: { some: { ...TERMINATED_BY_DISPATCHER_WHERE, dispatcherCustody: 'ISOLATED', certMode: { not: 'HTTP_PER_HOST' } } } },
    select: { id: true, role: true, parentId: true, containerName: true },
  });
  if (!dispatchers.length) return [];
  const deps = injected ?? await defaultDeps();
  const repaired: string[] = [];
  for (const d of dispatchers) {
    try {
      if (!(await deps.drifted(d))) continue;
      console.warn(`[DispatcherTls] ${d.containerName}: its broker identity changed (rotated secret) — recreating it`);
      await deps.recreate(d.id);
      repaired.push(d.containerName);
    } catch (e) { console.error(`[DispatcherTls] ${d.containerName}: identity repair failed:`, (e as Error).message); }
  }
  return repaired;
}
