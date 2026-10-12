// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation — BOLA matrix for SCOPED staff, DELETES and the CASCADE, plus what must NOT change
 * (unscoped operator, admin, client, module off, Keycloak admin role on a scoped account). Real
 * database, config apply and DNS mocked. Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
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

describeRealDb('delegation BOLA — scoped staff: deletes, cascade, unchanged accounts (real database)', dbUrl, () => {
  let s: Seed;
  beforeAll(async () => { s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'scd'); }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'post' | 'put' | 'delete', path: string, body?: object, kc?: string) => {
    const r = request(s.app)[method](path).set('x-test-user', s.id[who]);
    return (kc ? r.set('x-test-kc', kc) : r).send(body ?? {});
  };
  const exists = async (model: 'domain' | 'route' | 'service' | 'backend', key: string) =>
    (await (s.prisma[model] as unknown as { count: (a: object) => Promise<number> }).count({ where: { id: s.id[key] } })) === 1;

  it('outside the perimeter — another one, shared, missing, an instance — nothing is deleted (404 / 403)', async () => {
    const outside: Array<[string, string]> = [
      [`/api/domains/${s.id.dB}`, 'dB'], [`/api/routes/${s.id.rB}`, 'rB'], [`/api/services/${s.id.sShared}?permanent=true`, 'sShared'],
      [`/api/services/${s.id.sB}`, 'sB'], [`/api/backends/${s.id.bShared}`, 'bShared'], [`/api/domains/${RANDOM_ID}`, ''],
    ];
    for (const [p] of outside) expect([p, (await call('opA', 'delete', p)).status]).toEqual([p, 404]);
    expect(await Promise.all([exists('domain', 'dB'), exists('route', 'rB'), exists('service', 'sShared'), exists('service', 'sB'), exists('backend', 'bShared')])).toEqual([true, true, true, true, true]);
    for (const target of [s.id.iA, s.id.master]) {
      const r = await call('opA', 'delete', `/api/traefik/instances/${target}`);
      expect([r.status, r.body.code]).toEqual([403, 'SCOPE_FORBIDDEN']); // structural: admin only
    }
    expect((await call('vwA', 'delete', `/api/routes/${s.id.rA}`)).body.code).toBe('SCOPE_FORBIDDEN');
  });

  it('CASCADE: deleting a domain takes its exclusive services and backends; shared ones survive, only detached', async () => {
    expect((await call('opA', 'delete', `/api/domains/${s.id.dA2}`)).status).toBe(200);
    expect(await Promise.all([exists('domain', 'dA2'), exists('route', 'rC'), exists('route', 'rCSA')])).toEqual([false, false, false]);
    expect([await exists('service', 'sCasc'), await exists('backend', 'bCasc')]).toEqual([false, false]); // exclusive → gone
    expect([await exists('service', 'sCascShared'), await exists('route', 'rCSB')]).toEqual([true, true]); // shared → detached, alive
    expect(await exists('backend', 'bCascShared')).toBe(true); // was also on sB (another perimeter)
    expect(await s.prisma.serviceBackend.count({ where: { backendId: s.id.bCascShared, serviceId: s.id.sB } })).toBe(1);
    expect(await Promise.all([exists('domain', 'dB'), exists('service', 'sB'), exists('route', 'rB')])).toEqual([true, true, true]);
  });

  it('a purged service takes its exclusive backends; a shared backend is only detached; a route, its exclusive service', async () => {
    expect((await call('opA', 'delete', `/api/routes/${s.id.rSA}`)).status).toBe(200); // sShared keeps its rSB route
    expect(await exists('service', 'sShared')).toBe(true);
    expect((await call('opA', 'delete', `/api/services/${s.id.sA}?permanent=true`)).status).toBe(200);
    expect([await exists('service', 'sA'), await exists('route', 'rA'), await exists('backend', 'bA')]).toEqual([false, false, false]);
    expect(await exists('backend', 'bShared')).toBe(true); // still used by sB
    expect(await s.prisma.serviceBackend.count({ where: { backendId: s.id.bShared } })).toBe(1);
  });

  it('an own unused backend can be deleted; archive keeps restoration as a safety net', async () => {
    const own = await call('opA', 'post', '/api/backends', { name: `${s.T}-own`, host: `${s.T}-own.lan` });
    expect((await call('opA', 'delete', `/api/backends/${own.body.id}`)).status).toBe(200);
    const svc = await call('opA', 'post', '/api/services', { name: `${s.T}-arch`, backends: [{ host: `${s.T}-arch.lan`, port: 80 }] });
    expect((await call('opA', 'post', '/api/routes', { name: `${s.T}-arch-r`, domainId: s.id.dA, subdomain: 'arch', serviceId: svc.body.id, serviceUrl: 'http://x:1' })).status).toBe(201);
    expect((await call('opA', 'delete', `/api/services/${svc.body.id}`)).body.archived).toBe(true);
    expect((await call('opA', 'post', `/api/services/${svc.body.id}/restore`)).status).toBe(200);
  });

  it('UNCHANGED — an unscoped operator stays global and still deletes nothing; an admin does everything', async () => {
    expect((await call('opG', 'put', `/api/domains/${s.id.dB}`, { description: 'global' })).status).toBe(200);
    const del = await call('opG', 'delete', `/api/routes/${s.id.rB}`);
    expect([del.status, del.body.code]).toEqual([403, 'FORBIDDEN']);
    expect((await call('admin', 'get', '/api/users')).status).toBe(200);
    expect((await call('admin', 'put', `/api/services/${s.id.sB}`, { description: 'admin' })).status).toBe(200);
  });

  it('UNCHANGED — a CLIENT keeps its own allow-list (no write, CLIENT_FORBIDDEN)', async () => {
    const r = await call('clA', 'put', `/api/domains/${s.id.dA}`, { description: 'client' });
    expect([r.status, r.body.code]).toEqual([403, 'CLIENT_FORBIDDEN']);
    expect((await call('clA', 'get', `/api/domains/${s.id.dA}`)).status).toBe(200);
  });

  it('a scoped account stays capped at OPERATOR even with a Keycloak admin role (no escape from the perimeter)', async () => {
    const users = await call('kcA', 'get', '/api/users', undefined, 'traefik-admin');
    expect([users.status, users.body.code]).toEqual([403, 'SCOPE_FORBIDDEN']);
    expect((await call('kcA', 'put', `/api/domains/${s.id.dB}`, { description: 'kc' }, 'traefik-admin')).status).toBe(404);
    const me = await call('kcA', 'get', '/api/users/me', undefined, 'traefik-admin');
    expect([me.body.role, me.body.scoped, me.body.permissions.includes('domains:delete'), me.body.permissions.includes('users:read')]).toEqual(['OPERATOR', true, true, false]);
  });

  it('DELEGATION_ENABLED off: nobody is scoped — the scoped operator is a global operator again', async () => {
    delete process.env.DELEGATION_ENABLED;
    try {
      expect((await call('opA', 'put', `/api/domains/${s.id.dB}`, { description: 'off' })).status).toBe(200);
      const del = await call('opA', 'delete', `/api/routes/${s.id.rB}`);
      expect([del.status, del.body.code]).toEqual([403, 'FORBIDDEN']); // its role, nothing vouched
      expect((await call('opA', 'get', '/api/users/me')).body.scoped).toBe(false);
    } finally { process.env.DELEGATION_ENABLED = 'true'; }
  });
});
