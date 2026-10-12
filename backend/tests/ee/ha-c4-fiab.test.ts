// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C4-fiab (fakes, nothing reaches Docker):
 *  - a degraded HA is repaired: a Master left as `-rollback` is restored when it is gone, a stale
 *    `-rollback` dropped (a fresh one — a recreate in progress — kept), a stopped replica started, a
 *    healthy replica left in MAINT put back; containers without CD's labels are never touched;
 *  - teardown by identity: a container merely NAMED like a replica / the edge is not removed;
 *  - `masterHa enable` without a valid `--replicas N` is a clear error (it yielded NaN).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type C = { Id: string; State: string; Created: number; Labels: Record<string, string> };
const containers = new Map<string, C>();
const calls: string[] = [];
const edgeState = new Map<string, string>();
jest.unstable_mockModule('../../src/services/traefik/dockerClient.js', () => ({
  docker: {}, CONFIG_BASE_PATH: '/tmp', HOST_CONFIG_PATH: '/tmp', HOST_CERTS_PATH: '/tmp', TRAEFIK_IMAGE: 't', LEGACY_FLAT_NETWORK: 'traefik_network',
  findContainerByName: async (n: string) => containers.get(n) ?? null,
  ensureControlNetwork: async () => {}, removeNetworkIfExists: async () => {}, connectContainerToNetwork: async () => {}, disconnectContainerFromNetwork: async () => {},
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, listNetworkContainerNames: async () => [],
}));
jest.unstable_mockModule('../../src/ee/masterHa/haAdmin.js', () => ({
  serverStats: async (_s: string, server: string) => (edgeState.has(server) ? [{ backend: 'be_websecure', server, sessions: 0, status: edgeState.get(server) }] : []),
  setServerState: async (_s: string, server: string, st: string) => { calls.push(`edge:${server}:${st}`); },
  setServerAddr: async () => {}, waitServer: async () => true,
}));
const { repairMaster, repairReplicas, STALE_ROLLBACK_MS } = await import('../../src/ee/masterHa/haRepair.js');
const { removeReplica, existingReplicas } = await import('../../src/ee/masterHa/replicas.js');
const { removeEdge } = await import('../../src/ee/masterHa/edge.js');
const { replicasArg } = await import('../../src/ee/masterHa/masterHaCli.js');

const client = {
  getContainer: (id: string) => ({
    rename: async ({ name }: { name: string }) => { calls.push(`rename:${id}->${name}`); }, start: async () => { calls.push(`start:${id}`); },
    remove: async () => { calls.push(`remove:${id}`); }, inspect: async () => ({}),
    exec: async () => ({ start: async () => { const { Readable } = await import('node:stream'); return Readable.from(['OK']); } }),
  }),
  listContainers: async () => [...containers.entries()].map(([name, c]) => ({ Id: c.Id, Names: [`/${name}`], Labels: c.Labels, State: c.State })),
} as never;
const NOW = 2_000_000_000_000;
const cd = (Id: string, State: string, extra: Record<string, string> = {}, ageMs = 0): C => ({ Id, State, Created: (NOW - ageMs) / 1000, Labels: { 'traefik-manager': 'instance', ...extra } });
beforeEach(() => { containers.clear(); calls.length = 0; edgeState.clear(); });

describe('lot C4 — the Master left as -rollback', () => {
  it('the Master gone → restored from -rollback (renamed back, started)', async () => {
    containers.set('traefik-master-rollback', cd('rb', 'exited'));
    expect(await repairMaster('traefik-master', client, NOW)).toEqual([expect.stringMatching(/restored/)]);
    expect(calls).toEqual(['rename:rb->traefik-master', 'start:rb']);
  });
  it('the Master runs → a stale -rollback removed, a fresh one (a recreate in progress) kept, an unlabeled one never touched', async () => {
    containers.set('traefik-master', cd('m', 'running'));
    containers.set('traefik-master-rollback', cd('rb', 'exited', {}, STALE_ROLLBACK_MS - 60_000));
    expect(await repairMaster('traefik-master', client, NOW)).toEqual([]);
    containers.set('traefik-master-rollback', cd('rb', 'exited', {}, STALE_ROLLBACK_MS + 60_000));
    expect(await repairMaster('traefik-master', client, NOW)).toEqual([expect.stringMatching(/stale/)]);
    containers.set('traefik-master-rollback', { Id: 'other', State: 'exited', Created: 0, Labels: {} });
    containers.delete('traefik-master');
    expect(await repairMaster('traefik-master', client, NOW)).toEqual([]);
    expect(calls).toEqual(['remove:rb']);
  });
});

describe('lot C4 — degraded replicas', () => {
  it('a stopped replica is started; a healthy one left in MAINT goes back to the pool; an unlabeled homonym is ignored', async () => {
    containers.set('traefik-master-r2', cd('r2', 'exited', { 'centraldispatch.ha.replicaOf': 'traefik-master' }));
    containers.set('traefik-master-r3', { Id: 'r3', State: 'exited', Created: 0, Labels: {} });
    edgeState.set('r1', 'UP'); edgeState.set('r2', 'MAINT'); // HAProxy server names (haTopology.serverName)
    const done = await repairReplicas('traefik-master', ['traefik-master', 'traefik-master-r2', 'traefik-master-r3'], client);
    expect(calls).toEqual(['start:r2', 'edge:r2:ready']);
    expect(done).toHaveLength(2);
  });
});

describe('lot C4 — teardown by identity', () => {
  it('a container merely named like a replica or the edge is never removed', async () => {
    containers.set('traefik-master-r2', { Id: 'impostor', State: 'running', Created: 0, Labels: {} });
    containers.set('traefik-master-edge', { Id: 'edge-impostor', State: 'running', Created: 0, Labels: { 'centraldispatch.edge': 'another-master' } });
    await removeReplica('traefik-master-r2', client, 'traefik-master');
    await removeEdge('traefik-master', client);
    expect(await existingReplicas('traefik-master', client)).toEqual([]);
    expect(calls).toEqual([]);
    containers.set('traefik-master-r2', cd('r2', 'running', { 'centraldispatch.ha.replicaOf': 'traefik-master' }));
    expect(await existingReplicas('traefik-master', client)).toEqual(['traefik-master-r2']);
  });
});

describe('lot C4 — masterHa enable --replicas', () => {
  it('missing or not a number → a clear error; a number → it', () => {
    expect(() => replicasArg([])).toThrow(/--replicas N is required/);
    expect(() => replicasArg(['--replicas'])).toThrow(/required/);
    expect(() => replicasArg(['--replicas', 'two'])).toThrow(/required/);
    expect(replicasArg(['--replicas', '3'])).toBe(3);
  });
});
