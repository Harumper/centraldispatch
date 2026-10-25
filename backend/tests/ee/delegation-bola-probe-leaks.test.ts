// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2 — no backend enumeration through the junction measures, real database: on an operator's service carrying a
 * backend NOT granted to it (bOther), the answers of POST /api/services/:id/tls-probe and …/backends/health name only the
 * backends it sees (no id, host or name of bOther; the probe count too), while an admin still gets everything. The probe
 * and the TCP check are stood in for (no network in the test: documentation addresses); they touch every junction like
 * the real ones — only what the routes RETURN is under test. Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { Router } from 'express';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));
jest.unstable_mockModule('../../src/services/backendProbe/junctionProbe.js', () => ({
  DEBOUNCE_MS: 60_000, MAX_PER_RUN: 10, probeUpdate: () => ({}), probeJunctions: async () => {}, probeServiceInBackground: () => {},
  probeServiceJunctions: async (serviceId: string) => { // like the real one: every junction attempted now, the count returned
    const prisma = (await import('../../src/config/database.js')).default;
    return (await prisma.serviceBackend.updateMany({ where: { serviceId }, data: { tlsProbeAttemptAt: new Date() } })).count;
  },
}));
jest.unstable_mockModule('../../src/routes/services/healthCheck.js', () => ({
  checkTcpConnection: async () => ({ online: true, responseTime: 1 }), performHealthCheck: async () => ({}), default: Router(),
}));

describeRealDb('P1 v2 — tls-probe and backends/health never name a backend the operator cannot see (real database)', dbUrl, () => {
  let s: Seed; const host: Record<string, string> = {};
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bgl');
    const { prisma, T, id, ip } = s;
    for (const [k, n] of [['bMine', 50], ['bOther', 51]] as const) { host[k] = ip(n); id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host: host[k] } })).id; }
    await prisma.backendAccessGrant.create({ data: { userId: id.opB, backendId: id.bMine, mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 } });
    id.sLeak = (await prisma.service.create({ data: { name: `${T}-sLeak`, loadBalancer: true } })).id;
    await prisma.route.create({ data: { name: `${T}-rLeak`, domainId: id.dB, serviceId: id.sLeak, serviceUrl: 'http://x:1', subdomain: 'rleak' } });
    await prisma.serviceBackend.createMany({ data: [{ serviceId: id.sLeak, backendId: id.bMine, port: 9001 }, { serviceId: id.sLeak, backendId: id.bOther, port: 7777 }] });
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, path: string) => request(s.app).post(path).set('x-test-user', s.id[who]).send({});
  const leaks = (body: unknown) => { const t = JSON.stringify(body); return [t.includes(s.id.bOther), t.includes(host.bOther), t.includes(`${s.T}-bOther`)]; };

  it('tls-probe: an operator gets only its visible junctions and their count; nothing of the other backend', async () => {
    const r = await call('opB', `/api/services/${s.id.sLeak}/tls-probe`);
    expect(r.status).toBe(200);
    expect(leaks(r.body)).toEqual([false, false, false]);
    expect((r.body.junctions as Array<{ backendId: string }>).map((j) => j.backendId)).toEqual([s.id.bMine]);
    expect(r.body.probed).toBe(1); // 2 junctions probed, 1 it can see
  });

  it('backends/health: an operator is told about its visible backends only; nothing of the other one', async () => {
    const r = await call('opB', `/api/services/${s.id.sLeak}/backends/health`);
    expect(r.status).toBe(200);
    expect(leaks(r.body)).toEqual([false, false, false]);
    expect((r.body.backends as Array<{ host: string }>).map((b) => b.host)).toEqual([host.bMine]);
  });

  it('an admin still gets every junction (unchanged) — and the check ran on both junctions for everyone', async () => {
    const probe = await call('admin', `/api/services/${s.id.sLeak}/tls-probe`);
    expect([probe.body.probed, (probe.body.junctions as unknown[]).length, leaks(probe.body)[1]]).toEqual([2, 2, true]);
    const health = await call('admin', `/api/services/${s.id.sLeak}/backends/health`);
    expect((health.body.backends as Array<{ host: string }>).map((b) => b.host).sort()).toEqual([host.bMine, host.bOther].sort());
    expect(await s.prisma.serviceBackend.count({ where: { serviceId: s.id.sLeak, lastHealthCheck: { not: null } } })).toBe(2);
  });
});
