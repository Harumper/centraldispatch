// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The « ‹master›-errors » container: hardened code-owned spec (the API's own image, read-only,
 * no capability, non-root, no port), idempotent (kept / started / replaced in place — never
 * duplicated), wired only to app-owned networks (cd-err-* + the Master's dispatchers' cd-ctrl-*),
 * and it never blocks a dispatcher's network teardown.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import type Docker from 'dockerode';

const calls: string[] = [];
type C = { Id: string; Names: string[]; State: string; Labels: Record<string, string> };
let containers: C[] = []; let seq = 0;
const net = {
  ensureControlNetwork: jest.fn(async (n: string) => { calls.push(`ensure-net ${n}`); }),
  connectContainerToNetwork: jest.fn(async (n: string, c: string) => { calls.push(`connect ${c} → ${n}`); }),
  disconnectContainerFromNetwork: jest.fn(async (n: string, c: string) => { calls.push(`disconnect ${c} ← ${n}`); }),
  removeNetworkIfExists: jest.fn(async (n: string) => { calls.push(`rm-net ${n}`); }),
};
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {}, ...net, listNetworkContainerNames: async () => [],
  controlNetworkName: (c: string) => `cd-ctrl-${c.replace(/^traefik-/, '')}`,
  findContainerByName: async (name: string) => containers.find((c) => c.Names.includes(`/${name}`)) ?? null,
}));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findMany: async () => [{ containerName: 'traefik-lab' }, { containerName: 'traefik-shop' }] } } }));

const { buildErrorPagesSpec, ensureErrorPages, removeErrorPages, errorNetworkName } = await import('../src/services/traefik/errorPagesContainer.js');
const { nonMasterMembers } = await import('../src/services/traefik/networkLifecycle.js');

const fake = {
  getContainer: (id: string) => ({
    inspect: async () => { if (id === 'not-a-container') throw new Error('no'); return { Image: 'sha256:api' }; },
    start: async () => { calls.push(`start ${id}`); containers.find((c) => c.Id === id)!.State = 'running'; },
    remove: async () => { calls.push(`remove ${id}`); containers = containers.filter((c) => c.Id !== id); },
  }),
  createContainer: async (spec: Docker.ContainerCreateOptions) => {
    const c = { Id: `c${++seq}`, Names: [`/${spec.name}`], State: 'created', Labels: spec.Labels as Record<string, string> };
    containers.push(c); calls.push(`create ${spec.name}`);
    return { start: async () => { c.State = 'running'; calls.push(`start ${c.Id}`); } };
  },
} as unknown as Docker;
const MASTER = { id: 'm1', containerName: 'traefik-edge' };
const MASTER_C: C = { Id: 'master', Names: ['/traefik-edge'], State: 'running', Labels: {} };
beforeEach(() => { containers = [MASTER_C]; calls.length = 0; seq = 0; });

describe('error-page container spec (code-owned, hardened)', () => {
  const spec = buildErrorPagesSpec('traefik-edge', 'sha256:api', ['node', 'dist/errorPages/errorServer.js']);
  it('the API\'s own image, fixed entrypoint, non-root, read-only, no capability, no-new-privileges, no port, bounded', () => {
    expect(spec).toMatchObject({ name: 'traefik-edge-errors', Image: 'sha256:api', Entrypoint: ['node', 'dist/errorPages/errorServer.js'], User: '65534:65534' });
    expect(spec.HostConfig).toMatchObject({ NetworkMode: 'cd-err-edge', ReadonlyRootfs: true, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], PidsLimit: 64 });
    expect(spec.HostConfig!.PortBindings).toBeUndefined();
    expect(spec.ExposedPorts).toBeUndefined();
    expect(spec.HostConfig!.Privileged).toBeUndefined();
    expect(spec.Env).toEqual(['NODE_ENV=production']); // no secret
  });
  it('the spec hash only moves with its inputs', () => {
    const again = buildErrorPagesSpec('traefik-edge', 'sha256:api', ['node', 'dist/errorPages/errorServer.js']);
    const newer = buildErrorPagesSpec('traefik-edge', 'sha256:api-v2', ['node', 'dist/errorPages/errorServer.js']);
    expect(again.Labels).toEqual(spec.Labels);
    expect(newer.Labels!['centraldispatch.errorpages.spec']).not.toBe(spec.Labels!['centraldispatch.errorpages.spec']);
  });
});

describe('ensureErrorPages (idempotent, app-owned networks only)', () => {
  it('first time: cd-err network, Master attached hot, container created + started, then the dispatchers\' cd-ctrl', async () => {
    await (async () => { const os = await import('os'); jest.spyOn(os.default, 'hostname').mockReturnValue('self'); })();
    await ensureErrorPages(MASTER, fake);
    expect(calls).toEqual(['ensure-net cd-err-edge', 'connect traefik-edge → cd-err-edge', 'create traefik-edge-errors', 'start c1',
      'connect traefik-edge-errors → cd-ctrl-lab', 'connect traefik-edge-errors → cd-ctrl-shop']);
    expect(calls.some((c) => c.includes('cd-ext-'))).toBe(false);
  });
  it('again: nothing created (only idempotent network connects); a stopped one is just started', async () => {
    await ensureErrorPages(MASTER, fake); calls.length = 0;
    await ensureErrorPages(MASTER, fake);
    expect(calls.filter((c) => /create|remove|start/.test(c))).toEqual([]);
    containers[1].State = 'exited';
    await ensureErrorPages(MASTER, fake);
    expect(calls.filter((c) => /create|remove|start/.test(c))).toEqual([`start ${containers[1].Id}`]);
    expect(containers).toHaveLength(2);
  });
  it('a container of another spec (older image) is replaced in place — never duplicated', async () => {
    containers = [MASTER_C, { Id: 'old', Names: ['/traefik-edge-errors'], State: 'running', Labels: { 'centraldispatch.errorpages.spec': 'stale' } }];
    await ensureErrorPages(MASTER, fake);
    expect(calls.filter((c) => /create|remove/.test(c))).toEqual(['remove old', 'create traefik-edge-errors']);
    expect(containers.map((c) => c.Names[0])).toEqual(['/traefik-edge', '/traefik-edge-errors']);
  });
  it('Master not deployed yet (config applied before its deploy): nothing created', async () => {
    containers = [];
    await ensureErrorPages(MASTER, fake);
    expect(calls).toEqual([]);
  });
  it('never throws (a failure leaves Traefik\'s bare errors, it must not block a deploy)', async () => {
    const broken = { ...fake, createContainer: async () => { throw new Error('docker down'); } } as unknown as Docker;
    await expect(ensureErrorPages(MASTER, broken)).resolves.toBeUndefined();
  });
  it('Master deleted: container removed, Master detached, cd-err network removed', async () => {
    await ensureErrorPages(MASTER, fake); calls.length = 0;
    await removeErrorPages('traefik-edge', fake);
    expect(calls).toEqual(['remove c1', 'disconnect traefik-edge ← cd-err-edge', 'rm-net cd-err-edge']);
    expect(errorNetworkName('traefik-edge')).toBe('cd-err-edge');
  });
});

describe('dispatcher teardown is not blocked by the error-page container', () => {
  it('nonMasterMembers ignores the Master AND its error-page container', () => {
    expect(nonMasterMembers(['traefik-edge', 'traefik-edge-errors'], 'traefik-edge')).toEqual([]);
    expect(nonMasterMembers(['traefik-edge', 'traefik-edge-errors', 'stray'], 'traefik-edge')).toEqual(['stray']);
  });
});
