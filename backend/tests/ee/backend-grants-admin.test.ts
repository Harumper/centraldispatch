// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c — the admin API of backend grants, real database: an operator's grants and creation flag are read and replaced
 * by an administrator only; ranges are validated (port-scoped needs one, locked has none, start ≤ end); a CLIENT / an
 * ADMIN is no grant target; a delegated account never reaches it; the shortcut grants a backend to every OPERATOR of a
 * container (not its viewer nor its client); an operator's backend list carries its access (mode, range).
 * Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

describeRealDb('P1 v2-c — admin API of backend grants (real database)', dbUrl, () => {
  let s: Seed;
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bga');
    s.id.bG1 = (await s.prisma.backend.create({ data: { name: `${s.T}-bG1`, host: s.ip(40) } })).id;
    s.id.bG2 = (await s.prisma.backend.create({ data: { name: `${s.T}-bG2`, host: `${s.T}-g2.lan` } })).id;
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'post' | 'put', path: string, body?: object) => request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const url = (who: string) => `/api/delegation/users/${s.id[who]}/backend-grants`;

  it('an admin replaces an operator\'s grants and flag; the list says which hosts are names (prefilled, before the floor)', async () => {
    const put = await call('admin', 'put', url('opB'), { canCreateBackends: true, grants: [
      { backendId: s.id.bG1, mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 }, { backendId: s.id.bG2, mode: 'LOCKED' },
    ] });
    expect(put.status).toBe(200);
    const got = (await call('admin', 'get', url('opB'))).body as { canCreateBackends: boolean; grants: Array<{ name: string; mode: string; portStart: number | null; hostIsName: boolean }> };
    expect(got.canCreateBackends).toBe(true);
    expect(got.grants.map((g) => [g.name.replace(`${s.T}-`, ''), g.mode, g.portStart, g.hostIsName]).sort()).toEqual([['bG1', 'PORT_SCOPED', 9000, false], ['bG2', 'LOCKED', null, true]]);
    // replaced, not merged: bG2 goes, bG1 changes
    await call('admin', 'put', url('opB'), { canCreateBackends: false, grants: [{ backendId: s.id.bG1, mode: 'FULL' }] });
    expect(await s.prisma.backendAccessGrant.findMany({ where: { userId: s.id.opB }, select: { backendId: true, mode: true, portStart: true } })).toEqual([{ backendId: s.id.bG1, mode: 'FULL', portStart: null }]);
  });

  it('ranges are validated: port-scoped needs one, locked has none, both ends, start ≤ end; unknown backend 404', async () => {
    for (const g of [{ mode: 'PORT_SCOPED' }, { mode: 'LOCKED', portStart: 1, portEnd: 2 }, { mode: 'FULL', portStart: 10 }, { mode: 'FULL', portStart: 20, portEnd: 10 }]) {
      expect((await call('admin', 'put', url('opB'), { canCreateBackends: false, grants: [{ backendId: s.id.bG1, ...g }] })).status).toBe(400);
    }
    const missing = await call('admin', 'put', url('opB'), { canCreateBackends: false, grants: [{ backendId: '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01', mode: 'FULL' }] });
    expect([missing.status, missing.body.code]).toEqual([404, 'BACKEND_NOT_FOUND']);
  });

  it('a CLIENT or an ADMIN is no grant target (409); a delegated account never reaches the API (403)', async () => {
    for (const who of ['clA', 'admin']) expect([who, (await call('admin', 'get', url(who))).status]).toEqual([who, 409]);
    for (const who of ['opA', 'vwA', 'clA']) {
      expect([who, (await call(who, 'get', url('opB'))).status]).toEqual([who, 403]);
      expect([who, (await call(who, 'put', url(who), { canCreateBackends: true, grants: [] })).status]).toEqual([who, 403]);
    }
  });

  it('shortcut: a backend granted to every OPERATOR of a container — not its viewer, not its client', async () => {
    const r = await call('admin', 'post', `/api/delegation/instances/${s.id.iA}/backend-grants`, { backendId: s.id.bG2, mode: 'PORT_SCOPED', portStart: 8000, portEnd: 8010 });
    expect([r.status, r.body.granted]).toEqual([200, 2]); // opA and kcA (OPERATOR, granted iA)
    const holders = (await s.prisma.backendAccessGrant.findMany({ where: { backendId: s.id.bG2 }, select: { userId: true } })).map((g) => g.userId).sort();
    expect(holders).toEqual([s.id.opA, s.id.kcA].sort());
    // v2-d, an aid: opB's view counts the OTHER holders of each backend (a shared host suggests a port range)
    const view = (await call('admin', 'get', url('opB'))).body as { holders: Record<string, number> };
    expect(view.holders[s.id.bG2]).toBe(2);
    expect((await call('admin', 'get', url('opA'))).body.holders[s.id.bG2]).toBe(1); // kcA only, never itself
  });

  it('an operator\'s backend list carries its access; an admin\'s carries none', async () => {
    const mine = ((await call('opA', 'get', '/api/backends')).body as Array<{ id: string; access?: object }>).find((b) => b.id === s.id.bG2);
    expect(mine?.access).toEqual({ mode: 'PORT_SCOPED', portStart: 8000, portEnd: 8010 });
    const admin = ((await call('admin', 'get', '/api/backends')).body as Array<{ id: string; access?: object }>).find((b) => b.id === s.id.bG2);
    expect(admin && 'access' in admin).toBe(false);
  });
});
