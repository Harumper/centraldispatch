// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C4-séc (fakes, nothing reaches Docker):
 *  - the edge: a changed spec at start-up pulls the image FIRST, never removes the running edge (it alone
 *    holds the public ports), reports the drift; `recreateEdge` creates the new one before the old one
 *    stops and restarts the old one if the new one cannot start;
 *  - `certsMaster disable` is refused while HA is configured or an edge exists.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'c4-edge-'));
const calls: string[] = [];
let found: Record<string, unknown> | null = null;
let edgeExists = false;
jest.unstable_mockModule('../../src/services/traefik/dockerClient.js', () => ({
  docker: {}, CONFIG_BASE_PATH: base, HOST_CONFIG_PATH: base, HOST_CERTS_PATH: base, TRAEFIK_IMAGE: 'traefik:test', LEGACY_FLAT_NETWORK: 'traefik_network',
  findContainerByName: async (name: string) => (name.endsWith('-edge') && name.startsWith('traefik-master') ? (edgeExists ? { Id: 'e' } : found) : null),
  ensureControlNetwork: async () => {}, removeNetworkIfExists: async () => {}, connectContainerToNetwork: async () => {}, disconnectContainerFromNetwork: async () => {},
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, listNetworkContainerNames: async () => [],
}));
jest.unstable_mockModule('../../src/services/traefik/containerCreator.js', () => ({ ensureImagePulled: async (img: string) => { calls.push(`pull:${img}`); }, createContainer: async () => ({}), ensureLetsencryptOwnership: async () => {} }));
const settings = { masterReplicas: 1 };
const updates: unknown[] = [];
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  appSettings: { findUnique: async () => settings, update: async (a: unknown) => { updates.push(a); return a; } },
  traefikInstance: { findMany: async () => [{ id: 'm', name: 'master', containerName: 'traefik-master' }] },
  $disconnect: async () => {},
} }));
const { ensureEdge, recreateEdge, EDGE_IMAGE } = await import('../../src/ee/masterHa/edge.js');
const { haBlocksDisable, main } = await import('../../src/cli/certsMaster.js');

const ports = [{ name: 'websecure', port: 443 }, { name: 'web', port: 80 }] as never;
function client(opts: { startFails?: boolean } = {}) {
  const container = (id: string) => ({
    id, start: async () => { calls.push(`start:${id}`); if (opts.startFails && id === 'traefik-master-edge-next') throw new Error('port is already allocated'); },
    stop: async () => { calls.push(`stop:${id}`); }, remove: async () => { calls.push(`remove:${id}`); }, kill: async () => { calls.push(`reload:${id}`); },
    rename: async ({ name }: { name: string }) => { calls.push(`rename:${id}->${name}`); },
  });
  return { getContainer: (id: string) => container(id), createContainer: async (spec: { name: string }) => { calls.push(`create:${spec.name}`); return container(spec.name); } } as never;
}
beforeEach(() => { calls.length = 0; found = null; edgeExists = false; settings.masterReplicas = 1; updates.length = 0; });

describe('lot C4 — the edge is never removed automatically', () => {
  it('a changed spec: image pulled FIRST, the running edge kept (no remove, no create), drift reported', async () => {
    found = { Id: 'old', State: 'running', Labels: { 'centraldispatch.edge.spec': 'stale' } };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await ensureEdge('traefik-master', ports, ['traefik-master', 'traefik-master-r2'], { client: client() });
    expect(calls.filter((c) => !c.startsWith('reload'))).toEqual([`pull:${EDGE_IMAGE}`]);
    expect(warn.mock.calls[0][0]).toMatch(/DRIFT/);
    warn.mockRestore();
  });
  it('no edge yet → pulled, then created and started', async () => {
    await ensureEdge('traefik-master', ports, ['traefik-master'], { client: client() });
    expect(calls).toEqual([`pull:${EDGE_IMAGE}`, 'create:traefik-master-edge', 'start:traefik-master-edge']);
  });
  it('recreateEdge: image first, the new edge created BEFORE the old stops, then renamed', async () => {
    found = { Id: 'old', State: 'running', Labels: {} };
    await recreateEdge('traefik-master', ports, ['traefik-master'], client());
    expect(calls).toEqual([`pull:${EDGE_IMAGE}`, 'create:traefik-master-edge-next', 'stop:old', 'start:traefik-master-edge-next', 'remove:old', 'rename:traefik-master-edge-next->traefik-master-edge']);
  });
  it('recreateEdge: the new one cannot start → the old one serves again, nothing lost', async () => {
    found = { Id: 'old', State: 'running', Labels: {} };
    await expect(recreateEdge('traefik-master', ports, ['traefik-master'], client({ startFails: true }))).rejects.toThrow(/previous one serves again/);
    expect(calls.slice(-3)).toEqual(['start:traefik-master-edge-next', 'start:old', 'remove:traefik-master-edge-next']);
    expect(calls).not.toContain('remove:old');
  });
});

describe('lot C4 — certsMaster disable is guarded by HA', () => {
  it('refused with replicas ≥ 2 or an edge present — nothing switched; allowed otherwise', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    settings.masterReplicas = 2;
    expect(await haBlocksDisable()).toMatch(/masterHa disable/);
    expect(await main(['disable'])).toBe(2);
    expect(updates).toEqual([]); // the mode was never switched
    settings.masterReplicas = 1; edgeExists = true;
    expect(await haBlocksDisable()).toMatch(/edge \(traefik-master-edge\)/);
    edgeExists = false;
    expect(await haBlocksDisable()).toBeNull();
    log.mockRestore();
  });
});
