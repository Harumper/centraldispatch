// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2 — BOLA matrix of backend GRANTS for a scoped OPERATOR, real database. opB (perimeter iB, creation flag OFF) holds
 * bFull (FULL), bFullR (FULL, ports 8000-8099), bPort (PORT_SCOPED 9000-9009), bLock (LOCKED, on its service sBx); bOther
 * is granted to nobody. Every action and both creation paths (backend / service entries, route URL) obey the mode:
 * 404 for what is not granted (no oracle), 403 BACKEND_LOCKED / BACKEND_PORT_OUT_OF_RANGE / BACKEND_CREATE_FORBIDDEN, rows
 * untouched; opA (flag ON) creates a host and gets FULL on it; the delegated host floor still applies; an admin is not
 * concerned. Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

describeRealDb('P1 v2 — backend grants: modes, ports, creation (real database)', dbUrl, () => {
  let s: Seed; const host: Record<string, string> = {}; const j: Record<string, string> = {};
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bgr');
    const { prisma, T, id, ip } = s;
    const mk = async (k: string, n: number) => { host[k] = ip(n); id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host: host[k] } })).id; };
    await mk('bFull', 20); await mk('bFullR', 21); await mk('bPort', 22); await mk('bLock', 23); await mk('bOther', 24);
    await prisma.backendAccessGrant.createMany({ data: [
      { userId: id.opB, backendId: id.bFull, mode: 'FULL' }, { userId: id.opB, backendId: id.bFullR, mode: 'FULL', portStart: 8000, portEnd: 8099 },
      { userId: id.opB, backendId: id.bPort, mode: 'PORT_SCOPED', portStart: 9000, portEnd: 9009 }, { userId: id.opB, backendId: id.bLock, mode: 'LOCKED' },
    ] });
    id.sBx = (await prisma.service.create({ data: { name: `${T}-sBx`, loadBalancer: true } })).id; // several backends: a load-balanced service
    await prisma.route.create({ data: { name: `${T}-rBx`, domainId: id.dB, serviceId: id.sBx, serviceUrl: 'http://x:1', subdomain: 'rbx' } });
    j.lock = (await prisma.serviceBackend.create({ data: { serviceId: id.sBx, backendId: id.bLock, port: 80 } })).id;
    j.port = (await prisma.serviceBackend.create({ data: { serviceId: id.sBx, backendId: id.bPort, port: 9000 } })).id;
    // an admin attached a backend NOT granted to opB on its service: invisible to it, never detached by it
    j.other = (await prisma.serviceBackend.create({ data: { serviceId: id.sBx, backendId: id.bOther, port: 7777 } })).id;
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) =>
    request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const expectCode = async (r: Promise<request.Response> | request.Response, status: number, code?: string) => {
    const res = await r;
    expect([res.status, code ? res.body.code : undefined]).toEqual([status, code]);
  };
  const junctions = async () => (await s.prisma.serviceBackend.findMany({ where: { serviceId: s.id.sBx }, select: { backendId: true, port: true, weight: true }, orderBy: { port: 'asc' } }));

  it('visibility: an operator sees exactly its granted backends — in every mode; nothing else (404)', async () => {
    const names = ((await call('opB', 'get', '/api/backends')).body as Array<{ name: string }>).map((b) => b.name.replace(`${s.T}-`, '')).filter((n) => !n.includes('.')).sort();
    expect(names.filter((n) => ['bFull', 'bFullR', 'bPort', 'bLock', 'bOther', 'bShared', 'bA'].includes(n))).toEqual(['bFull', 'bFullR', 'bLock', 'bPort']);
    for (const b of ['bOther', 'bShared', 'bA']) await expectCode(call('opB', 'get', `/api/backends/${s.id[b]}`), 404);
    expect((await call('opB', 'get', `/api/backends/${s.id.bLock}`)).status).toBe(200);
  });

  it('the backend itself: FULL edits (under the host floor) and deletes when unused; PORT_SCOPED / LOCKED never (403); not granted: 404', async () => {
    await expectCode(call('opB', 'put', `/api/backends/${s.id.bFull}`, { description: 'mine' }), 200);
    await expectCode(call('opB', 'put', `/api/backends/${s.id.bFull}`, { host: '127.0.0.1' }), 403, 'BACKEND_HOST_RESERVED'); // the floor, unchanged
    for (const b of ['bPort', 'bLock']) {
      await expectCode(call('opB', 'put', `/api/backends/${s.id[b]}`, { description: 'no' }), 403, 'BACKEND_LOCKED');
      await expectCode(call('opB', 'delete', `/api/backends/${s.id[b]}`), 403, 'BACKEND_LOCKED');
    }
    await expectCode(call('opB', 'put', `/api/backends/${s.id.bOther}`, { description: 'no' }), 404);
    expect((await s.prisma.backend.findUnique({ where: { id: s.id.bPort } }))!.description).toBeNull();
  });

  it('attach to its service: PORT_SCOPED / FULL ranges obeyed, LOCKED never, not granted 404, a new host needs the flag', async () => {
    const attach = (body: object) => call('opB', 'post', `/api/services/${s.id.sBx}/backends`, body);
    await expectCode(attach({ backendId: s.id.bPort, port: 9100 }), 403, 'BACKEND_PORT_OUT_OF_RANGE');
    await expectCode(attach({ backendId: s.id.bFullR, port: 7000 }), 403, 'BACKEND_PORT_OUT_OF_RANGE');
    await expectCode(attach({ backendId: s.id.bLock, port: 81 }), 403, 'BACKEND_LOCKED');
    await expectCode(attach({ host: host.bLock, port: 82 }), 403, 'BACKEND_LOCKED'); // by host: the same backend, the same rule
    await expectCode(attach({ backendId: s.id.bOther, port: 80 }), 404);
    await expectCode(attach({ host: s.ip(30), port: 80 }), 403, 'BACKEND_CREATE_FORBIDDEN');
    expect(await s.prisma.backend.count({ where: { host: s.ip(30) } })).toBe(0);
    await expectCode(attach({ backendId: s.id.bPort, port: 9005 }), 201);
    await expectCode(attach({ host: host.bPort, port: 9006 }), 201);
    await expectCode(attach({ backendId: s.id.bFullR, port: 8050 }), 201);
  });

  it('junctions: a LOCKED one is never changed nor detached; a PORT_SCOPED one keeps to its range and can be detached', async () => {
    await expectCode(call('opB', 'put', `/api/services/${s.id.sBx}/backends/${j.lock}`, { weight: 5 }), 403, 'BACKEND_LOCKED');
    await expectCode(call('opB', 'delete', `/api/services/${s.id.sBx}/backends/${j.lock}`), 403, 'BACKEND_LOCKED');
    await expectCode(call('opB', 'put', `/api/services/${s.id.sBx}/backends/${j.port}`, { port: 9100 }), 403, 'BACKEND_PORT_OUT_OF_RANGE');
    await expectCode(call('opB', 'put', `/api/services/${s.id.sBx}/backends/${j.port}`, { port: 9007 }), 200);
    expect((await junctions()).find((x) => x.backendId === s.id.bLock)).toEqual({ backendId: s.id.bLock, port: 80, weight: 1 });
    await expectCode(call('opB', 'delete', `/api/services/${s.id.sBx}/backends/${j.port}`), 200); // PORT_SCOPED: detach allowed
  });

  it('a service\'s backend list: the junctions it cannot detach (LOCKED, not granted) are kept when omitted — silently; its own ones follow the list', async () => {
    const label: Record<string, string> = { [s.id.bLock]: 'bLock', [s.id.bOther]: 'bOther', [s.id.bPort]: 'bPort', [s.id.bFullR]: 'bFullR' };
    const now = async () => (await junctions()).map((x) => [label[x.backendId], x.port]).sort();
    const put = (backends: object[]) => call('opB', 'put', `/api/services/${s.id.sBx}`, { backends });
    await expectCode(put([{ backendId: s.id.bLock, port: 83 }]), 403, 'BACKEND_LOCKED'); // a NEW junction on a locked backend
    await expectCode(put([{ backendId: s.id.bPort, port: 9999 }]), 403, 'BACKEND_PORT_OUT_OF_RANGE');
    await expectCode(put([{ backendId: s.id.bOther, port: 80 }]), 404);
    const r = await put([{ backendId: s.id.bPort, port: 9001 }]); // omits bLock, bOther, bFullR and its other bPort ports
    expect(r.status).toBe(200);
    expect(await now()).toEqual([['bLock', 80], ['bOther', 7777], ['bPort', 9001]]); // FULL / PORT_SCOPED ones: detached by omission
    // no oracle: the response shows the service as GET does — nothing of the backend it cannot see
    const body = JSON.stringify(r.body);
    expect([body.includes(s.id.bOther), body.includes(host.bOther), body.includes(`${s.T}-bOther`)]).toEqual([false, false, false]);
    expect((r.body.backends as Array<{ backendId: string }>).map((b) => label[b.backendId]).sort()).toEqual(['bLock', 'bPort']);
    // the locked junction sent unchanged: kept as it is (never duplicated nor recreated)
    await expectCode(put([{ backendId: s.id.bLock, port: 80, protocol: 'http', weight: 1 }, { backendId: s.id.bPort, port: 9002 }]), 200);
    expect(await now()).toEqual([['bLock', 80], ['bOther', 7777], ['bPort', 9002]]);
    await expectCode(call('opB', 'post', '/api/services', { name: `${s.T}-sNewL`, backends: [{ backendId: s.id.bLock, port: 80 }] }), 403, 'BACKEND_LOCKED');
    await expectCode(call('opB', 'post', '/api/services', { name: `${s.T}-sNewP`, backends: [{ backendId: s.id.bPort, port: 9002 }] }), 201);
  });

  it('a route URL: a granted backend\'s mode and range, never a LOCKED one, a new host needs the flag (create and edit)', async () => {
    const route = (sub: string, url: string) => call('opB', 'post', '/api/routes', { name: `${s.T}-r-${sub}`, domainId: s.id.dB, subdomain: sub, serviceUrl: url });
    await expectCode(route('rp1', `http://${host.bPort}:9500`), 403, 'BACKEND_PORT_OUT_OF_RANGE');
    await expectCode(route('rl1', `http://${host.bLock}:80`), 403, 'BACKEND_LOCKED');
    await expectCode(route('rn1', `http://${s.ip(31)}:80`), 403, 'BACKEND_CREATE_FORBIDDEN');
    await expectCode(route('ro1', `http://${host.bOther}:80`), 409, 'BACKEND_HOST_UNAVAILABLE');
    const ok = await route('rp2', `http://${host.bPort}:9003`);
    expect(ok.status).toBe(201);
    await expectCode(call('opB', 'put', `/api/routes/${ok.body.id}`, { serviceUrl: `http://${s.ip(32)}:80` }), 403, 'BACKEND_CREATE_FORBIDDEN');
    await expectCode(call('opB', 'put', `/api/routes/${ok.body.id}`, { serviceUrl: `http://${host.bLock}:80` }), 403, 'BACKEND_LOCKED');
    expect(await s.prisma.backend.count({ where: { host: { in: [s.ip(31), s.ip(32)] } } })).toBe(0);
  });

  it('creation flag ON (opA): a new host is created under the floor and granted FULL to its creator; flag OFF (opB): 403', async () => {
    await expectCode(call('opB', 'post', '/api/backends', { name: `${s.T}-nb`, host: s.ip(33) }), 403, 'BACKEND_CREATE_FORBIDDEN');
    await expectCode(call('opA', 'post', '/api/backends', { name: `${s.T}-reserved`, host: '169.254.169.254' }), 403, 'BACKEND_HOST_RESERVED');
    const made = await call('opA', 'post', '/api/backends', { name: `${s.T}-na`, host: s.ip(34) });
    expect(made.status).toBe(201);
    expect(await s.prisma.backendAccessGrant.findUnique({ where: { userId_backendId: { userId: s.id.opA, backendId: made.body.id } }, select: { mode: true } })).toEqual({ mode: 'FULL' });
    const svc = await call('opA', 'post', '/api/services', { name: `${s.T}-sNa`, backends: [{ host: s.ip(35), port: 8080 }] });
    expect(svc.status).toBe(201);
    const created = await s.prisma.backend.findFirst({ where: { host: s.ip(35) }, select: { id: true } });
    expect(await s.prisma.backendAccessGrant.count({ where: { userId: s.id.opA, backendId: created!.id, mode: 'FULL' } })).toBe(1);
  });

  it('an administrator is not concerned (LOCKED / ungranted backends editable); a VIEWER keeps the exclusivity rule', async () => {
    await expectCode(call('admin', 'put', `/api/backends/${s.id.bLock}`, { description: 'admin' }), 200);
    await expectCode(call('admin', 'put', `/api/backends/${s.id.bOther}`, { description: 'admin' }), 200);
    const seen = ((await call('vwA', 'get', '/api/backends')).body as Array<{ name: string }>).map((b) => b.name.replace(`${s.T}-`, ''));
    expect(seen.filter((n) => ['bA', 'bCasc', 'bLock', 'bPort', 'bFull'].includes(n)).sort()).toEqual(['bA', 'bCasc']);
  });

  it('cascade: deleting its service never purges a PORT_SCOPED / LOCKED backend (only detached); a FULL exclusive one goes', async () => {
    const sv = (await s.prisma.service.create({ data: { name: `${s.T}-sCas` } })).id;
    await s.prisma.route.create({ data: { name: `${s.T}-rCas`, domainId: s.id.dB, serviceId: sv, serviceUrl: 'http://x:1', subdomain: 'rcas' } });
    const bCasFull = (await s.prisma.backend.create({ data: { name: `${s.T}-bCasFull`, host: s.ip(36) } })).id;
    const bCasPort = (await s.prisma.backend.create({ data: { name: `${s.T}-bCasPort`, host: s.ip(37) } })).id;
    await s.prisma.backendAccessGrant.createMany({ data: [{ userId: s.id.opB, backendId: bCasFull, mode: 'FULL' }, { userId: s.id.opB, backendId: bCasPort, mode: 'PORT_SCOPED', portStart: 1, portEnd: 65535 }] });
    await s.prisma.serviceBackend.createMany({ data: [{ serviceId: sv, backendId: bCasFull, port: 80 }, { serviceId: sv, backendId: bCasPort, port: 80 }] });
    await expectCode(call('opB', 'delete', `/api/services/${sv}?permanent=true`), 200);
    expect([await s.prisma.backend.count({ where: { id: bCasFull } }), await s.prisma.backend.count({ where: { id: bCasPort } })]).toEqual([0, 1]);
  });
});
