// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C4 — a degraded HA is repaired, not just reported (run by the reconcile: API start, Master deploy):
 *  - the Master left renamed `<master>-rollback` by an interrupted recreate: restored when the Master
 *    itself is gone (else every site is down), dropped when the Master runs and it is stale (> 10 min —
 *    a recreate in progress is never touched);
 *  - a wanted replica that is stopped (a `docker kill`, a crash restart policy gave up) is started;
 *  - a running replica that answers /ping but sits in MAINT / DRAIN at the edge (a rolling cut short) is
 *    put back in the pool.
 * Only containers carrying CD's labels are touched (an unrelated container with a matching name is not).
 */
import type Docker from 'dockerode';
import { docker, findContainerByName } from '../../services/traefik/dockerClient.js';
import { serverName } from './haTopology.js';
import { serverStats, setServerState } from './haAdmin.js';
import { edgeAdminSocket } from './edge.js';
import { pingsInside } from './replicas.js';

export const STALE_ROLLBACK_MS = 10 * 60_000;
const isCdInstance = (labels: Record<string, string> | undefined) => labels?.['traefik-manager'] === 'instance';

export async function repairMaster(master: string, client: Docker = docker, now: number = Date.now()): Promise<string[]> {
  const done: string[] = [];
  const rb = await findContainerByName(`${master}-rollback`, { client });
  if (!rb || !isCdInstance(rb.Labels)) return done;
  const main = await findContainerByName(master, { client });
  if (!main) {
    await client.getContainer(rb.Id).rename({ name: master });
    await client.getContainer(rb.Id).start().catch(() => {});
    done.push(`${master} restored from ${master}-rollback (an interrupted recreate)`);
  } else if (main.State === 'running' && now - rb.Created * 1000 > STALE_ROLLBACK_MS) {
    await client.getContainer(rb.Id).remove({ force: true });
    done.push(`stale ${master}-rollback removed`);
  }
  return done;
}

export async function repairReplicas(master: string, wanted: string[], client: Docker = docker): Promise<string[]> {
  const done: string[] = [];
  for (const name of wanted.slice(1)) {
    const c = await findContainerByName(name, { client });
    if (!c || c.Labels?.['centraldispatch.ha.replicaOf'] !== master) continue;
    if (c.State !== 'running') { await client.getContainer(c.Id).start(); done.push(`${name} started (it was ${c.State})`); }
  }
  for (const name of wanted) {
    const stats = await serverStats(edgeAdminSocket(master), serverName(master, name)).catch(() => []);
    if (!stats.some((s) => /^(MAINT|DRAIN)/.test(s.status))) continue;
    if (!(await pingsInside(name, client))) continue; // not healthy: left out on purpose
    await setServerState(edgeAdminSocket(master), serverName(master, name), 'ready');
    done.push(`${name} back in the edge pool (it was left in maintenance)`);
  }
  return done;
}
