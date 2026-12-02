// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — the credential context a container is created with is the one ITS build loaded, passed
 * explicitly: two deploys in flight (Dispatcher A and B, each with its own broker secret) never hand
 * one's secret to the other's container (before: read back from shared fields of traefikService
 * after an `await` — a concurrent build in between overwrote them).
 */
import { describe, it, expect, jest } from '@jest/globals';
import os from 'os';
import path from 'path';
import fs from 'fs';

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'c2-race-'));
for (const n of ['traefik-a', 'traefik-b']) fs.mkdirSync(path.join(base, n));
const rows: Record<string, Record<string, unknown>> = {
  a: { id: 'a', name: 'a', containerName: 'traefik-a', role: 'DISPATCHER', parentId: 'm', config: null, domains: [], children: [], entryPoints: [] },
  b: { id: 'b', name: 'b', containerName: 'traefik-b', role: 'DISPATCHER', parentId: 'm', config: null, domains: [], children: [], entryPoints: [] },
};
const created: Array<{ container: string; secret: unknown }> = [];
const composed: Array<{ container: string; secret: unknown }> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findUnique: async ({ where }: { where: { id: string } }) => rows[where.id], update: async () => ({}) } } }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker: { getContainer: () => ({}) }, CONFIG_BASE_PATH: base, findContainerByName: async () => null }));
jest.unstable_mockModule('../src/services/traefik/networkPreflight.js', () => ({ preflightInstanceTopology: async () => ({ plan: { applied: [], blockers: [] } }) }));
jest.unstable_mockModule('../src/services/traefik/networkLifecycle.js', () => ({ provisionInstanceNetworks: async () => {} }));
jest.unstable_mockModule('../src/services/traefik/errorPagesContainer.js', () => ({ ensureErrorPages: async () => {}, attachErrorPagesToDispatcher: async () => {} }));
jest.unstable_mockModule('../src/services/certSocle/master/acmeChannel.js', () => ({ ensureAcmeChannelIfFiles: async () => false, ensureAcmeChannel: async () => false, ensureApiChannel: async () => false }));
const secretOf = (ctx: { dispatcherEnv?: string[] }) => ctx.dispatcherEnv?.find((e) => e.startsWith('HTTPREQ_PASSWORD='));
jest.unstable_mockModule('../src/services/traefik/composeGenerator.js', () => ({
  generateDockerCompose: async (i: { containerName: string }, _p: string, ctx: { dispatcherEnv?: string[] }) => { composed.push({ container: i.containerName, secret: secretOf(ctx) }); return {}; },
  createContainer: async (i: { containerName: string }, _p: string, ctx: { dispatcherEnv?: string[] }) => { created.push({ container: i.containerName, secret: secretOf(ctx) }); },
}));
const { deployInstance } = await import('../src/services/traefik/containerManager.js');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('lot C2 — no secret crosses containers', () => {
  it('A\'s build is slow, B\'s fast and in between: each container gets its own broker secret', async () => {
    const build = (id: string, ms: number) => async () => { await sleep(ms); return { dispatcherEnv: [`HTTPREQ_PASSWORD=secret-${id}`] }; };
    await Promise.all([deployInstance('a', build('a', 40)), (async () => { await sleep(5); return deployInstance('b', build('b', 1)); })()]);
    expect(created.sort((x, y) => x.container.localeCompare(y.container))).toEqual([{ container: 'traefik-a', secret: 'HTTPREQ_PASSWORD=secret-a' }, { container: 'traefik-b', secret: 'HTTPREQ_PASSWORD=secret-b' }]);
    expect(composed.every((c) => c.secret === `HTTPREQ_PASSWORD=secret-${c.container.slice(-1)}`)).toBe(true);
  });
  it('a build that returns nothing (tests, a caller without credentials) → an empty context, never another build\'s', async () => {
    created.length = 0;
    await deployInstance('a', async () => {});
    expect(created).toEqual([{ container: 'traefik-a', secret: undefined }]);
  });
});
