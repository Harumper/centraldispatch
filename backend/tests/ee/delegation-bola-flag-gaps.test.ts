// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot G — the creation flag no longer reaches what another perimeter targets, real database. opA (perimeter iA, flag ON)
 * and opB (perimeter iB, flag OFF), seeded by scopedSeed.
 *  - G1 (T1): a host with NO backend row that a route URL OUTSIDE the perimeter targets (a TCP route of iB) answers 409
 *    BACKEND_HOST_UNAVAILABLE on every write path, nothing created; a route URL INSIDE the perimeter, a look-alike URL, a
 *    granted backend row also targeted elsewhere and an administrator are not concerned.
 *  - G2 (T2): a route URL is a target even when the route links an existing service (a TCP route serves it directly) —
 *    floor, other perimeters, grants and the flag apply (it was unchecked: 127.0.0.1 passed); a NEW target becomes a
 *    backend row granted FULL to its creator (flag ON). The URL the UI derives (a junction of the route's service, a
 *    LOCKED one included) and an unchanged URL are not a new target; an invisible junction is no exemption (no oracle).
 *  - G3 (T4): re-pointing a backend's host IS adding a host — the creation flag, FULL access or not; the unchanged host
 *    the UI re-sends with every edit is no re-pointing; FULL without the flag still edits, attaches and uses its ports.
 *  - G3b: an edit that makes a route's URL LIVE (HTTP → TCP, linking a TCP route to a service) re-validates it, unchanged
 *    or not — an administrator's fallback URL to a restricted target is never switched on; a legitimate one is.
 *  - G-dns: the stored host re-sent EXACTLY is no host write — a grandfathered DNS-named backend stays editable; any other
 *    host (another name, a restricted or new address) is judged in full; a case variant is the stored host (one spelling).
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
    // G2: opB's service sB holds a LOCKED backend (bLk, port 80) and an admin's backend not granted to it (bHid, 7777);
    // bOpA is granted to opA only; an administrator's legacy TCP route of iB targets a host with no row
    h.opA = ip(65); h.lk = ip(70); h.legacy = ip(71); h.hid = ip(73);
    const be = async (k: string, host: string) => { id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host } })).id; };
    await be('bOpA', h.opA); await be('bLk', h.lk); await be('bHid', h.hid);
    await prisma.backendAccessGrant.createMany({ data: [{ userId: id.opA, backendId: id.bOpA, mode: 'FULL' }, { userId: id.opB, backendId: id.bLk, mode: 'LOCKED' }] });
    await prisma.serviceBackend.createMany({ data: [{ serviceId: id.sB, backendId: id.bLk, port: 80 }, { serviceId: id.sB, backendId: id.bHid, port: 7777 }] });
    id.tLegacy = (await tcp('tLegacy', 'dB', 'sB', `tcp://${h.legacy}:6000`)).id;
    // G3: a backend granted FULL to opB (flag OFF); sB load-balanced (several backends)
    h.fb = ip(74); await be('bFb', h.fb);
    await prisma.backendAccessGrant.create({ data: { userId: id.opB, backendId: id.bFb, mode: 'FULL' } });
    await prisma.service.update({ where: { id: id.sB }, data: { loadBalancer: true } });
    // G3b: an administrator's HTTP routes on sB (it has junctions: their URL is only a fallback) and an unlinked TCP route
    const http = async (k: string, url: string, extra: object = {}) => {
      id[k] = (await prisma.route.create({ data: { name: `${T}-${k}`, domainId: id.dB, serviceId: id.sB, serviceUrl: url, subdomain: k.toLowerCase(), ...extra } })).id;
    };
    await http('hLo', 'http://127.0.0.1:8080'); await http('hOpA', `http://${h.rowShared}:80`); await http('hOwn', `http://${h.fb}:80`);
    await http('tUnl', 'tcp://127.0.0.1:22', { type: 'TCP', serviceId: null });
    // G-dns: a backend named by DNS, granted FULL to opB before the IPv4-only rule
    h.dns = `${T}-bdns.lan`; await be('bDns', h.dns);
    await prisma.backendAccessGrant.create({ data: { userId: id.opB, backendId: id.bDns, mode: 'FULL' } });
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

  describe('G2 — a route URL on an existing service is a target', () => {
    const route = (who: string, sub: string, body: object) =>
      call(who, 'post', '/api/routes', { name: `${s.T}-g2${sub}`, domainId: s.id[who === 'opA' ? 'dA' : 'dB'], subdomain: `g2${sub}`, ...body });

    it('flag OFF (opB), its own service: the floor, other perimeters and the flag apply — nothing created', async () => {
      await expectCode(route('opB', 'lo', { serviceId: s.id.sB, type: 'TCP', serviceUrl: '127.0.0.1:22' }), 403, 'BACKEND_HOST_RESERVED');
      await expectCode(route('opB', 'oa', { serviceId: s.id.sB, type: 'TCP', serviceUrl: `${h.opA}:5432` }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(route('opB', 'nw', { serviceId: s.id.sB, type: 'TCP', serviceUrl: `${s.ip(66)}:5432` }), 403, 'BACKEND_CREATE_FORBIDDEN');
      await expectCode(route('opB', 'hd', { serviceId: s.id.sB, type: 'TCP', serviceUrl: `${h.hid}:7777` }), 409, 'BACKEND_HOST_UNAVAILABLE'); // an invisible junction: no exemption
      expect(await s.prisma.route.count({ where: { name: { startsWith: `${s.T}-g2` } } })).toBe(0);
      expect(await rows(s.ip(66))).toBe(0);
    });

    it('flag ON (opA): a new target becomes a backend row granted FULL to it, on create and on edit — no junction added', async () => {
      const before = await s.prisma.serviceBackend.count({ where: { serviceId: s.id.sA } });
      const made = await route('opA', 'new', { serviceId: s.id.sA, type: 'TCP', serviceUrl: `${s.ip(67)}:5432` });
      expect(made.status).toBe(201);
      await expectCode(call('opA', 'put', `/api/routes/${made.body.id}`, { serviceUrl: `${s.ip(68)}:5433` }), 200);
      for (const host of [s.ip(67), s.ip(68)]) {
        const row = await s.prisma.backend.findFirst({ where: { host }, select: { id: true } });
        expect(await s.prisma.backendAccessGrant.count({ where: { userId: s.id.opA, backendId: row!.id, mode: 'FULL' } })).toBe(1);
      }
      expect(await s.prisma.serviceBackend.count({ where: { serviceId: s.id.sA } })).toBe(before);
    });

    it('the URL the UI derives — a junction of the route\'s service, a LOCKED one included — is no new target; another port is', async () => {
      const made = await route('opB', 'lk', { serviceId: s.id.sB, serviceUrl: `http://${h.lk}:80` });
      expect(made.status).toBe(201);
      await expectCode(call('opB', 'put', `/api/routes/${made.body.id}`, { serviceId: s.id.sB, serviceUrl: `http://${h.lk}:80`, enabled: false }), 200);
      await expectCode(route('opB', 'lk22', { serviceId: s.id.sB, type: 'TCP', serviceUrl: `tcp://${h.lk}:22` }), 403, 'BACKEND_LOCKED');
      expect(await s.prisma.backendAccessGrant.findUnique({ where: { userId_backendId: { userId: s.id.opB, backendId: s.id.bLk } }, select: { mode: true } })).toEqual({ mode: 'LOCKED' });
    });

    it('an unchanged URL (re-sent with an edit) is no new target: allowed, no row made of a legacy host', async () => {
      await expectCode(call('opB', 'put', `/api/routes/${s.id.tLegacy}`, { serviceUrl: `${h.legacy}:6000`, enabled: false }), 200);
      expect(await rows(h.legacy)).toBe(0);
      await expectCode(call('opB', 'put', `/api/routes/${s.id.tLegacy}`, { serviceUrl: `${h.legacy}:6001` }), 403, 'BACKEND_CREATE_FORBIDDEN');
    });

    it('an administrator is not concerned: its route URL makes no row', async () => {
      await expectCode(route('admin', 'adm', { domainId: s.id.dB, serviceId: s.id.sB, type: 'TCP', serviceUrl: `${s.ip(72)}:5432` }), 201);
      expect(await rows(s.ip(72))).toBe(0);
    });
  });

  describe('G3 — re-pointing a backend needs the creation flag', () => {
    const edit = (who: string, k: string, body: object) => call(who, 'put', `/api/backends/${s.id[k]}`, body);

    it('FULL without the flag (opB): a new host is 403 BACKEND_CREATE_FORBIDDEN, the row unchanged', async () => {
      await expectCode(edit('opB', 'bFb', { host: s.ip(75) }), 403, 'BACKEND_CREATE_FORBIDDEN');
      await expectCode(edit('opB', 'bFb', { host: '127.0.0.1' }), 403, 'BACKEND_HOST_RESERVED'); // the floor first, unchanged
      expect((await s.prisma.backend.findUnique({ where: { id: s.id.bFb } }))!.host).toBe(h.fb);
    });

    it('FULL without the flag still manages: the UI edit (host re-sent unchanged), attach on its service, any port', async () => {
      await expectCode(edit('opB', 'bFb', { name: `${s.T}-bFb2`, host: h.fb, description: 'mine', tags: ['x'] }), 200);
      await expectCode(call('opB', 'post', `/api/services/${s.id.sB}/backends`, { backendId: s.id.bFb, port: 8443 }), 201);
      expect((await s.prisma.backend.findUnique({ where: { id: s.id.bFb } }))!.description).toBe('mine');
    });

    it('with the flag (opA): re-points under the floor and the other-perimeter rules (G1)', async () => {
      await expectCode(edit('opA', 'bOpA', { host: h.tcpB }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(edit('opA', 'bOpA', { host: '169.254.169.254' }), 403, 'BACKEND_HOST_RESERVED');
      await expectCode(edit('opA', 'bOpA', { host: s.ip(76) }), 200);
      expect((await s.prisma.backend.findUnique({ where: { id: s.id.bOpA } }))!.host).toBe(s.ip(76));
    });

    it('an administrator re-points any backend', async () => {
      await expectCode(edit('admin', 'bHid', { host: s.ip(77) }), 200);
    });
  });

  describe('G3b — an edit that makes the URL live is a rewrite', () => {
    const put = (k: string, body: object) => call('opB', 'put', `/api/routes/${s.id[k]}`, body);
    const typeOf = async (k: string) => (await s.prisma.route.findUnique({ where: { id: s.id[k] }, select: { type: true, serviceId: true } }));

    it('an administrator\'s fallback URL to a restricted target is never switched on — unchanged URL or not; nothing changes', async () => {
      await expectCode(put('hLo', { type: 'TCP' }), 403, 'BACKEND_HOST_RESERVED');
      await expectCode(put('hLo', { type: 'TCP', serviceUrl: 'http://127.0.0.1:8080' }), 403, 'BACKEND_HOST_RESERVED');
      await expectCode(put('hOpA', { type: 'UDP' }), 409, 'BACKEND_HOST_UNAVAILABLE');
      await expectCode(put('tUnl', { serviceId: s.id.sB }), 403, 'BACKEND_HOST_RESERVED'); // linking a TCP route: it goes live too
      expect([await typeOf('hLo'), await typeOf('hOpA'), await typeOf('tUnl')]).toEqual([
        { type: 'HTTP', serviceId: s.id.sB }, { type: 'HTTP', serviceId: s.id.sB }, { type: 'TCP', serviceId: null }]);
    });

    it('an edit that leaves the URL a fallback is not concerned; a legitimate target is switched on', async () => {
      await expectCode(put('hLo', { enabled: false }), 200);
      await expectCode(put('hOwn', { type: 'TCP' }), 200); // its own FULL backend
      expect((await typeOf('hOwn'))!.type).toBe('TCP');
    });
  });

  describe('G-dns — an unchanged host is not re-judged', () => {
    const edit = (who: string, body: object) => call(who, 'put', `/api/backends/${s.id.bDns}`, body);
    const row = async () => (await s.prisma.backend.findUnique({ where: { id: s.id.bDns }, select: { host: true, description: true } }));

    it('a DNS-named backend: the UI edit (host re-sent as stored) saves; nothing else does', async () => {
      await expectCode(edit('opB', { name: `${s.T}-bDns`, host: h.dns, description: 'kept', tags: [] }), 200);
      await expectCode(edit('opB', { host: `${s.T}-other.lan` }), 400, 'BACKEND_HOST_IP_REQUIRED');
      await expectCode(edit('opB', { host: h.dns.toUpperCase() }), 200); // a case variant IS the stored host: the schema keeps one spelling
      await expectCode(edit('opB', { host: '127.0.0.1' }), 403, 'BACKEND_HOST_RESERVED');
      await expectCode(edit('opB', { host: s.ip(78) }), 403, 'BACKEND_CREATE_FORBIDDEN'); // a valid address: the flag (G3)
      expect(await row()).toEqual({ host: h.dns, description: 'kept' });
    });

    it('an administrator is not concerned', async () => {
      await expectCode(edit('admin', { host: `${s.T}-adm.lan` }), 200);
    });
  });
});
