// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Invariant (lot G, G-bis-3 recon) — an HTTP service never loses its LAST junction: with none, the generator serves each
 * of its routes' serviceUrl fallback (buildServiceConfig), a target no host rule checked at detach time. The only two
 * removal paths both keep one: DELETE …/backends/:junctionId refuses the last one for EVERY service (load-balanced or
 * not), and PUT /api/services needs ≥ 1 entry, each one a junction — a list keeping only a protected (LOCKED) junction
 * keeps it. Pinned here so a future change that opens the path fails. Real database: DELEGATION_DB_URL (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

describeRealDb('invariant — an HTTP service keeps its last junction (real database)', dbUrl, () => {
  let s: Seed; const j: Record<string, string> = {};
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'blj');
    const { prisma, T, id, ip } = s;
    const be = async (k: string, n: number, mode: 'FULL' | 'LOCKED') => {
      id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host: ip(n) } })).id;
      await prisma.backendAccessGrant.create({ data: { userId: id.opA, backendId: id[k], mode } });
    };
    await be('bOwn', 40, 'FULL'); await be('bLk', 41, 'LOCKED');
    // two services of opA's perimeter, NOT load-balanced, each with ONE junction and an administrator's fallback URL to
    // a restricted target on its HTTP route: if a junction-less state were reachable, that URL would go live
    for (const [k, b] of [['sOwn', 'bOwn'], ['sLk', 'bLk']]) {
      id[k] = (await prisma.service.create({ data: { name: `${T}-${k}`, loadBalancer: false } })).id;
      j[k] = (await prisma.serviceBackend.create({ data: { serviceId: id[k], backendId: id[b], port: 80 } })).id;
      await prisma.route.create({ data: { name: `${T}-r${k}`, domainId: id.dA, serviceId: id[k], serviceUrl: 'http://127.0.0.1:8080', subdomain: k.toLowerCase() } });
    }
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'put' | 'delete', path: string, body?: object) =>
    request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const junctions = (k: string) => s.prisma.serviceBackend.count({ where: { serviceId: s.id[k] } });

  it('DELETE of the last junction: refused for a non-load-balanced service too — the operator and the administrator', async () => {
    for (const who of ['opA', 'admin']) expect((await call(who, 'delete', `/api/services/${s.id.sOwn}/backends/${j.sOwn}`)).status).toBe(400);
    expect(await junctions('sOwn')).toBe(1);
  });

  it('PUT with an empty list: refused by the schema; nothing detached', async () => {
    for (const who of ['opA', 'admin']) expect((await call(who, 'put', `/api/services/${s.id.sOwn}`, { backends: [] })).status).toBe(400);
    expect(await junctions('sOwn')).toBe(1);
  });

  it('PUT keeping only a protected (LOCKED) junction: it stays — the service is never junction-less', async () => {
    const r = await call('opA', 'put', `/api/services/${s.id.sLk}`, { backends: [{ backendId: s.id.bLk, port: 80, protocol: 'http', weight: 1 }] });
    expect(r.status).toBe(200);
    expect(await s.prisma.serviceBackend.findMany({ where: { serviceId: s.id.sLk }, select: { id: true } })).toEqual([{ id: j.sLk }]);
  });

  it('a legitimate replacement still works: its own backend swapped for another of its own (≥ 1 junction throughout)', async () => {
    const r = await call('opA', 'put', `/api/services/${s.id.sOwn}`, { backends: [{ backendId: s.id.bOwn, port: 8080 }] });
    expect(r.status).toBe(200);
    expect(await s.prisma.serviceBackend.findMany({ where: { serviceId: s.id.sOwn }, select: { port: true } })).toEqual([{ port: 8080 }]);
  });
});
