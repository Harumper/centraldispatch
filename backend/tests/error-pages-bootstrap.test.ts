// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Start-up reconcile of the branded error pages: a Master deployed BEFORE the feature gets its
 * error-page container then its config — without a redeploy of the edge Traefik; an up-to-date
 * one sees no write at all; undeployed instances and standalone ones are left alone.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import yaml from 'js-yaml';

const base = await fs.mkdtemp(path.join(os.tmpdir(), 'ep-boot-'));
const order: string[] = [];
let deployed = new Set<string>();
let rows: Array<{ id: string; containerName: string; role: string; children: Array<{ id: string; containerName: string; role: string }> }> = [];
const findMany = jest.fn(async (args: { where: { role: string } }) => { order.push(`query role=${args.where.role}`); return rows; });
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findMany } } }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  CONFIG_BASE_PATH: base,
  findContainerByName: async (n: string) => (deployed.has(n) ? { Id: n, State: 'running' } : null),
}));
const ensureErrorPages = jest.fn(async (m: { containerName: string }) => { order.push(`ensure ${m.containerName}`); });
jest.unstable_mockModule('../src/services/traefik/errorPagesContainer.js', () => ({ ensureErrorPages }));
jest.unstable_mockModule('../src/services/certSocle/master/acmeChannel.js', () => ({ ensureAcmeChannelIfFiles: async () => false, ensureAcmeChannel: async () => false, ensureApiChannel: async () => false }));
const { reconcileErrorPagesOnStart } = await import('../src/services/traefik/errorPagesBootstrap.js');

/** What generation produces now (with the error pages) and what an older version left on disk. */
const NEW = (name: string) => ({ http: { routers: { 'cd-catch-all-http': { rule: 'PathPrefix(`/`)' } }, owner: name } });
const OLD = (name: string) => ({ http: { routers: {}, owner: name } });
const file = (c: string, role: string) => path.join(base, c, role === 'MASTER' ? 'dynamic/generated.yml' : 'dynamic.yml');
async function onDisk(c: string, role: string, doc: unknown) { await fs.mkdir(path.dirname(file(c, role)), { recursive: true }); await fs.writeFile(file(c, role), yaml.dump(doc)); }
const byId: Record<string, string> = { m1: 'traefik-edge', d1: 'traefik-lab', d2: 'traefik-shop' };
const ops = {
  build: async (id: string) => ({ dynamicConfig: NEW(byId[id]) }),
  generate: jest.fn(async (id: string) => { order.push(`generate ${byId[id]}`); await onDisk(byId[id], id === 'm1' ? 'MASTER' : 'DISPATCHER', NEW(byId[id])); }),
};

beforeEach(async () => {
  order.length = 0; ops.generate.mockClear(); ensureErrorPages.mockClear();
  rows = [{ id: 'm1', containerName: 'traefik-edge', role: 'MASTER', children: [{ id: 'd1', containerName: 'traefik-lab', role: 'DISPATCHER' }, { id: 'd2', containerName: 'traefik-shop', role: 'DISPATCHER' }] }];
  deployed = new Set(['traefik-edge', 'traefik-lab']); // traefik-shop not deployed
  await onDisk('traefik-edge', 'MASTER', OLD('traefik-edge'));
  await onDisk('traefik-lab', 'DISPATCHER', OLD('traefik-lab'));
});

describe('error pages — start-up reconcile', () => {
  it('a Master deployed BEFORE the feature: error-page container FIRST, then its config and its deployed dispatcher\'s (no redeploy)', async () => {
    const r = await reconcileErrorPagesOnStart(ops);
    expect(order).toEqual(['query role=MASTER', 'ensure traefik-edge', 'generate traefik-edge', 'generate traefik-lab']);
    expect(r).toEqual({ masters: 1, rewritten: ['traefik-edge', 'traefik-lab'] });
    expect(await fs.readFile(file('traefik-edge', 'MASTER'), 'utf-8')).toContain('cd-catch-all-http');
  });
  it('already up to date: no config write at all (only the idempotent container check)', async () => {
    await reconcileErrorPagesOnStart(ops); order.length = 0; ops.generate.mockClear();
    const r = await reconcileErrorPagesOnStart(ops);
    expect(ops.generate).not.toHaveBeenCalled();
    expect(order).toEqual(['query role=MASTER', 'ensure traefik-edge']);
    expect(r.rewritten).toEqual([]);
  });
  it('a Master not deployed: nothing (it gets its pages at deploy); only Masters are ever considered (standalone untouched)', async () => {
    deployed = new Set();
    const r = await reconcileErrorPagesOnStart(ops);
    expect(order).toEqual(['query role=MASTER']);
    expect(r).toEqual({ masters: 0, rewritten: [] });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { role: 'MASTER' } }));
  });
  it('never throws, and a failing instance does not stop the others', async () => {
    const failing = { build: async (id: string) => { if (id === 'm1') throw new Error('boom'); return { dynamicConfig: NEW(byId[id]) }; }, generate: ops.generate };
    await expect(reconcileErrorPagesOnStart(failing)).resolves.toMatchObject({ masters: 1, rewritten: ['traefik-lab'] });
  });
});
