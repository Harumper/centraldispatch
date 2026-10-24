// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — BOLA matrix for SCOPED staff, READS / WRITES / CREATIONS, real database (config
 * apply and DNS mocked). A scoped operator reads and edits only its perimeter (anything else = the
 * same 404 as a missing id, and the row is untouched); its creations must reference its perimeter
 * (a granted container, a domain / service / backend in scope; a host used elsewhere = 409); the
 * two-step wizard works through ownership; a scoped viewer mutates nothing.
 * Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const RANDOM_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

describeRealDb('delegation BOLA — scoped staff: reads, writes, creations (real database)', dbUrl, () => {
  let s: Seed;
  beforeAll(async () => { s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'scw'); }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, body?: object) =>
    request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const names = (rows: Array<{ name: string }>) => rows.map((r) => r.name.replace(`${s.T}-`, '')).filter((n) => !n.includes('@')).sort();
  const descOf = async (model: 'domain' | 'service', id: string) => ((await (s.prisma[model] as unknown as { findUnique: (a: object) => Promise<{ description: string | null }> }).findUnique({ where: { id } })).description);

  it('reads: a scoped operator / viewer sees its perimeter only; exclusive services and backends only', async () => {
    for (const who of ['opA', 'vwA']) {
      const domains = (await call(who, 'get', '/api/domains')).body as Array<{ name: string }>;
      expect(names(domains.filter((d) => d.name.startsWith(s.T)))).toEqual(['da.test', 'da2.test']);
      const services = (await call(who, 'get', '/api/services')).body as Array<{ name: string }>;
      expect(names(services.filter((x) => x.name.startsWith(s.T)))).toEqual(['sA', 'sCasc']);
      const backends = (await call(who, 'get', '/api/backends')).body as Array<{ name: string }>;
      expect(names(backends.filter((x) => x.name.startsWith(s.T)))).toEqual(['bA', 'bCasc']);
      for (const p of [`/api/domains/${s.id.dB}`, `/api/services/${s.id.sShared}`, `/api/backends/${s.id.bShared}`, `/api/routes/${s.id.rB}`]) {
        expect([who, p, (await call(who, 'get', p)).status]).toEqual([who, p, 404]);
      }
    }
  });

  it('a scoped VIEWER mutates nothing (403 SCOPE_FORBIDDEN, rows untouched), in or out of its perimeter', async () => {
    const tries: Array<[Parameters<typeof call>[1], string, object?]> = [
      ['put', `/api/domains/${s.id.dA}`, { description: 'viewer' }], ['post', '/api/domains', { name: `${s.T}-v.test`, traefikId: s.id.iA }],
      ['put', `/api/services/${s.id.sA}`, { description: 'viewer' }], ['delete', `/api/routes/${s.id.rA}`], ['delete', `/api/domains/${s.id.dA}`],
      ['post', `/api/traefik/instances/${s.id.iA}/deploy`], ['patch', `/api/routes/${s.id.rA}/toggle`], ['post', '/api/backends', { name: `${s.T}-vb`, host: `${s.T}-vb.lan` }],
    ];
    for (const [m, p, b] of tries) {
      const r = await call('vwA', m, p, b);
      expect([m, p, r.status, r.body.code]).toEqual([m, p, 403, 'SCOPE_FORBIDDEN']);
    }
    expect([await descOf('domain', s.id.dA), await descOf('service', s.id.sA)]).toEqual([null, null]);
    expect(await s.prisma.route.count({ where: { id: s.id.rA } })).toBe(1);
  });

  it('edits in the perimeter succeed; outside it (another perimeter, shared, missing) = 404 and nothing changes', async () => {
    expect((await call('opA', 'put', `/api/domains/${s.id.dA}`, { description: 'mine' })).status).toBe(200);
    expect((await call('opA', 'put', `/api/services/${s.id.sA}`, { description: 'mine' })).status).toBe(200);
    expect((await call('opA', 'patch', `/api/routes/${s.id.rA}/toggle`)).status).toBe(200);
    expect((await call('opA', 'put', `/api/backends/${s.id.bA}`, { description: 'mine' })).status).toBe(200);
    const outside: Array<[string, object]> = [
      [`/api/domains/${s.id.dB}`, { description: 'x' }], [`/api/domains/${RANDOM_ID}`, { description: 'x' }],
      [`/api/services/${s.id.sB}`, { description: 'x' }], [`/api/services/${s.id.sShared}`, { description: 'x' }],
      [`/api/backends/${s.id.bShared}`, { description: 'x' }], [`/api/routes/${s.id.rB}`, { enabled: false }],
    ];
    for (const [p, b] of outside) expect([p, (await call('opA', 'put', p, b)).status]).toEqual([p, 404]);
    expect([await descOf('domain', s.id.dB), await descOf('service', s.id.sShared), await descOf('service', s.id.sB)]).toEqual([null, null, null]);
    expect((await call('opA', 'patch', `/api/domains/${s.id.dA}/assign`, { traefikId: s.id.iB })).status).toBe(404); // never moved out
    expect((await call('opA', 'put', `/api/routes/${s.id.rA}`, { domainId: s.id.dB })).status).toBe(404); // nor re-pointed out
    expect((await call('opA', 'put', `/api/routes/${s.id.rA}`, { serviceId: s.id.sShared })).status).toBe(404);
    expect((await s.prisma.route.findUnique({ where: { id: s.id.rA } }))?.domainId).toBe(s.id.dA);
  });

  it('domain creation: on a granted container only (not another, not the Master, not unassigned); shared credentials refused', async () => {
    for (const traefikId of [s.id.iB, s.id.master, RANDOM_ID, undefined]) {
      expect((await call('opA', 'post', '/api/domains', { name: `${s.T}-no.test`, traefikId })).status).toBe(404);
    }
    const cred = await call('opA', 'post', '/api/domains', { name: `${s.T}-no.test`, traefikId: s.id.iA, dnsCredentialId: RANDOM_ID });
    expect([cred.status, cred.body.code]).toEqual([403, 'SHARED_CREDENTIAL_FORBIDDEN']);
    expect(await s.prisma.domain.count({ where: { name: `${s.T}-no.test` } })).toBe(0);
    expect((await call('opA', 'post', '/api/domains', { name: `${s.T}-new.test`, traefikId: s.id.iA })).status).toBe(201);
  });

  it('route creation: on a domain in scope, linked to a service in scope; a host used elsewhere = 409', async () => {
    const base = { name: `${s.T}-r-new`, serviceUrl: `http://${s.T}-ba.lan:80` };
    expect((await call('opA', 'post', '/api/routes', { ...base, domainId: s.id.dB })).status).toBe(404);
    expect((await call('opA', 'post', '/api/routes', { ...base, domainId: s.id.dA, serviceId: s.id.sB })).status).toBe(404);
    const taken = await call('opA', 'post', '/api/routes', { ...base, domainId: s.id.dA, subdomain: 'tk', serviceUrl: `http://${s.ip(1)}:80` });
    expect([taken.status, taken.body.code]).toEqual([409, 'BACKEND_HOST_UNAVAILABLE']);
    const bulk = await call('opA', 'post', '/api/routes/bulk', { domainId: s.id.dA, routes: [{ subdomain: 'bk', serviceId: s.id.sB, serviceUrl: 'http://x:1' }] });
    expect(bulk.status).toBe(404);
    expect((await call('opA', 'post', '/api/routes', { ...base, domainId: s.id.dA, subdomain: 'ok', serviceId: s.id.sA })).status).toBe(201);
  });

  it('the two-step wizard: a new service is owned by its scoped creator (only), then its route attaches it', async () => {
    const created = await call('opA', 'post', '/api/services', { name: `${s.T}-wiz`, backends: [{ host: s.ip(2), port: 8080 }] });
    expect(created.status).toBe(201);
    const sid = created.body.id as string;
    expect((await s.prisma.service.findUnique({ where: { id: sid } }))?.createdById).toBe(s.id.opA);
    expect((await call('opA', 'get', `/api/services/${sid}`)).status).toBe(200);
    expect((await call('opB', 'get', `/api/services/${sid}`)).status).toBe(404); // another scoped operator: invisible
    expect((await call('opB', 'post', '/api/routes', { name: `${s.T}-steal`, domainId: s.id.dB, serviceId: sid, serviceUrl: 'http://x:1' })).status).toBe(404);
    const r = await call('opA', 'post', '/api/routes', { name: `${s.T}-wiz-r`, domainId: s.id.dA, subdomain: 'wiz', serviceId: sid, serviceUrl: `http://${s.ip(2)}:8080` });
    expect(r.status).toBe(201);
    expect((await call('opA', 'get', `/api/services/${sid}`)).status).toBe(200); // now in scope through its route
  });

  it('service / backend creation never reaches another perimeter\'s backend (404 by id, 409 by host)', async () => {
    expect((await call('opA', 'post', '/api/services', { name: `${s.T}-x1`, backends: [{ backendId: s.id.bShared, port: 80 }] })).status).toBe(404);
    expect((await call('opA', 'post', `/api/services/${s.id.sA}/backends`, { backendId: s.id.bCascShared, port: 80 })).status).toBe(404);
    const byHost = await call('opA', 'post', '/api/backends', { name: `${s.T}-dup`, host: s.ip(1) });
    expect([byHost.status, byHost.body.code, byHost.body.id]).toEqual([409, 'BACKEND_HOST_UNAVAILABLE', undefined]); // never handed back
    const own = await call('opA', 'post', '/api/backends', { name: `${s.T}-own`, host: s.ip(3) });
    expect(own.status).toBe(201);
    // delegation hardening — a name (here one resolving into the VPN overlay) is refused to a delegated account, end to end
    const name = await call('opA', 'post', '/api/backends', { name: `${s.T}-nip`, host: '10.88.0.5.nip.io' });
    expect([name.status, name.body.code]).toEqual([400, 'BACKEND_HOST_IP_REQUIRED']);
    expect((await call('admin', 'post', '/api/backends', { name: `${s.T}-adm`, host: `${s.T}-ADM.lan` })).body.host).toBe(`${s.T}-adm.lan`); // an administrator: names allowed, one spelling
    expect((await call('opA', 'get', `/api/backends/${own.body.id}`)).status).toBe(200);
    expect((await call('opB', 'get', `/api/backends/${own.body.id}`)).status).toBe(404);
  });

  it('operations: only on an own, non-Master container; out of scope = 404 before anything runs', async () => {
    expect((await call('opA', 'patch', `/api/traefik/instances/${s.id.iA}/mark-dirty`)).status).toBe(200);
    for (const target of [s.id.iB, s.id.master, RANDOM_ID]) {
      for (const op of ['deploy', 'stop', 'apply', 'waf/deploy']) expect([op, (await call('opA', 'post', `/api/traefik/instances/${target}/${op}`)).status]).toEqual([op, 404]);
    }
    for (const [m, p] of [['put', `/api/traefik/instances/${s.id.iA}`], ['post', `/api/traefik/instances/${s.id.iA}/entrypoints`], ['get', '/api/users'], ['put', `/api/delegation/users/${s.id.opA}/grants`], ['get', '/api/settings']] as const) {
      const r = await call('opA', m, p, { traefikIds: [s.id.iA, s.id.iB] });
      expect([p, r.status, r.body.code]).toEqual([p, 403, 'SCOPE_FORBIDDEN']); // structural, admin, own perimeter: never
    }
    expect(await s.prisma.userInstanceGrant.count({ where: { userId: s.id.opA } })).toBe(1);
  });
});
