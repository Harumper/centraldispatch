// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot G — the creation flag no longer reaches what another perimeter targets, real database. opA (perimeter iA, flag ON)
 * and opB (perimeter iB, flag OFF), seeded by scopedSeed.
 *  - G1 (T1): a host with NO backend row that a route URL OUTSIDE the perimeter targets (a TCP route of iB) answers 409
 *    BACKEND_HOST_UNAVAILABLE on every write path, nothing created; a route URL INSIDE the perimeter, a look-alike URL, a
 *    granted backend row also targeted elsewhere and an administrator are not concerned.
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

describeRealDb('lot G — the creation flag stops at other perimeters (real database)', dbUrl, () => {
  let s: Seed; const h: Record<string, string> = {};
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bgg');
    const { prisma, T, id, ip } = s;
    h.tcpB = ip(60); h.tcpA = ip(61); h.look = ip(62); h.rowShared = ip(63);
    // an administrator's TCP routes target their serviceUrl directly — no backend row for these hosts
    const tcp = (k: string, domain: string, service: string, url: string) =>
      prisma.route.create({ data: { name: `${T}-${k}`, domainId: id[domain], serviceId: id[service], type: 'TCP', serviceUrl: url, subdomain: k.toLowerCase() } });
    await tcp('tB', 'dB', 'sB', `tcp://${h.tcpB}:5432`);             // another perimeter's target
    await tcp('tA', 'dA', 'sA', `${h.tcpA}:5432`);                   // its own perimeter's (no scheme, as the UI writes it)
    await tcp('tLook', 'dB', 'sB', `tcp://${h.look}.other.lan:5432`); // contains the address, targets another host
    // a backend row granted to opA (port range) that another perimeter's route URL ALSO targets: its row decides
    id.bRow = (await prisma.backend.create({ data: { name: `${T}-bRow`, host: h.rowShared } })).id;
    await prisma.backendAccessGrant.create({ data: { userId: id.opA, backendId: id.bRow, mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 } });
    await prisma.service.update({ where: { id: id.sA }, data: { loadBalancer: true } });
    await tcp('tRow', 'dB', 'sB', `tcp://${h.rowShared}:9001`);
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'post' | 'put', path: string, body?: object) =>
    request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const expectCode = async (r: Promise<request.Response>, status: number, code?: string) => {
    const res = await r;
    expect([res.status, code ? res.body.code : undefined]).toEqual([status, code]);
  };
  const rows = (host: string) => s.prisma.backend.count({ where: { host } });

  describe('G1 — a host only a route URL of another perimeter targets', () => {
    it('every write path of opA (flag ON) answers 409 BACKEND_HOST_UNAVAILABLE; nothing is created', async () => {
      const x = s.T;
      await expectCode(call('opA', 'post', '/api/backends', { name: `${x}-g1a`, host: h.tcpB }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(call('opA', 'post', `/api/services/${s.id.sA}/backends`, { host: h.tcpB, port: 5432 }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(call('opA', 'post', '/api/services', { name: `${x}-g1s`, backends: [{ host: h.tcpB, port: 5432 }] }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(call('opA', 'post', '/api/routes', { name: `${x}-g1r`, domainId: s.id.dA, subdomain: 'g1r', type: 'TCP', serviceUrl: `${h.tcpB}:5432` }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(call('opA', 'put', `/api/routes/${s.id.rA}`, { serviceUrl: `http://${h.tcpB}:8080` }), 409, 'BACKEND_HOST_UNAVAILABLE');
      expect(await rows(h.tcpB)).toBe(0);
      expect((await s.prisma.route.findUnique({ where: { id: s.id.rA } }))!.serviceUrl).toBe('http://x:1');
    });

    it('its own perimeter\'s route URL, a look-alike URL: not concerned — created and granted FULL as before', async () => {
      for (const [k, host] of [['own', h.tcpA], ['look', h.look]]) {
        const made = await call('opA', 'post', '/api/backends', { name: `${s.T}-g1${k}`, host });
        expect(made.status).toBe(201);
        expect(await s.prisma.backendAccessGrant.count({ where: { userId: s.id.opA, backendId: made.body.id, mode: 'FULL' } })).toBe(1);
      }
    });

    it('a granted backend ROW also targeted by another perimeter\'s route URL: its grant decides (range obeyed, usable)', async () => {
      await expectCode(call('opA', 'post', `/api/services/${s.id.sA}/backends`, { host: h.rowShared, port: 9100 }), 403, 'BACKEND_PORT_OUT_OF_RANGE');
      await expectCode(call('opA', 'post', `/api/services/${s.id.sA}/backends`, { host: h.rowShared, port: 9002 }), 201);
    });

    it('a flag-OFF operator keeps its own refusal; an administrator is not concerned', async () => {
      await expectCode(call('opB', 'post', '/api/backends', { name: `${s.T}-g1b`, host: s.ip(64) }), 403, 'BACKEND_CREATE_FORBIDDEN');
      await expectCode(call('admin', 'post', '/api/backends', { name: `${s.T}-g1adm`, host: h.tcpB }), 201);
    });
  });
});
