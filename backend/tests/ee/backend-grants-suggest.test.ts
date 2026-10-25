// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c finishing — the backends an operator's perimeter uses but that are not granted to it: PROPOSED to the admin,
 * never written. Exclusive (the perimeter rule, scopeWhere.backend without grants) → FULL suggested, shared → LOCKED; a
 * backend reached by a TCP route URL counts too (deduplicated with a junction); an already granted one is not proposed;
 * a delegate never reaches the endpoint. Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

describeRealDb('P1 v2-c — suggested backend grants (real database)', dbUrl, () => {
  let s: Seed;
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bgs');
    const { prisma, T, id, ip } = s;
    // the seed prefilled opA (FULL on bA, bCasc): drop bA's — the « inherited a service, nothing granted yet » case
    await prisma.backendAccessGrant.deleteMany({ where: { userId: id.opA, backendId: id.bA } });
    // a TCP route of its perimeter reaching bTcp by its URL only; bBoth reached by a junction of sA AND a TCP route URL
    id.bTcp = (await prisma.backend.create({ data: { name: `${T}-bTcp`, host: ip(60) } })).id;
    id.bBoth = (await prisma.backend.create({ data: { name: `${T}-bBoth`, host: ip(61) } })).id;
    await prisma.serviceBackend.create({ data: { serviceId: id.sA, backendId: id.bBoth, port: 8443 } });
    for (const [k, h] of [['Tcp', ip(60)], ['Both', ip(61)]] as const) {
      const svc = (await prisma.service.create({ data: { name: `${T}-s${k}`, type: 'TCP' } })).id;
      await prisma.route.create({ data: { name: `${T}-r${k}`, domainId: id.dA, serviceId: svc, type: 'TCP', serviceUrl: `tcp://${h}:5432`, subdomain: `r${k.toLowerCase()}` } });
    }
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  const call = (who: string, method: 'get' | 'put', path: string, body?: object) => request(s.app)[method](path).set('x-test-user', s.id[who]).send(body ?? {});
  const url = (who: string) => `/api/delegation/users/${s.id[who]}/suggested-backend-grants`;
  type Sug = { backendId: string; name: string; exclusive: boolean; suggestedMode: string; via: string[]; hostIsName: boolean };
  const mine = (rows: Sug[]) => rows.filter((r) => r.name.startsWith(s.T)).map((r) => [r.name.replace(`${s.T}-`, ''), r.exclusive ? 'exclusive' : 'shared', r.suggestedMode, r.via.join('+')]).sort();

  it('proposes what its perimeter uses and it is not granted: exclusive → FULL, shared → LOCKED, a route URL counts, deduplicated', async () => {
    const r = await call('admin', 'get', url('opA'));
    expect(r.status).toBe(200);
    expect(mine(r.body)).toEqual([
      ['bA', 'exclusive', 'FULL', 'junction'],
      ['bBoth', 'exclusive', 'FULL', 'junction+routeUrl'], // two paths, one proposal
      ['bCascShared', 'shared', 'LOCKED', 'junction'],
      ['bShared', 'shared', 'LOCKED', 'junction'],
      ['bTcp', 'shared', 'LOCKED', 'routeUrl'], // the perimeter rule is junction-based: a URL-only backend is never exclusive by it
    ]); // bCasc: already granted — not proposed
  });

  it('nothing is written by the proposal; once the admin grants them (the existing PUT), none is left', async () => {
    const before = await s.prisma.backendAccessGrant.count({ where: { userId: s.id.opA } });
    const rows = (await call('admin', 'get', url('opA'))).body as Sug[];
    expect(await s.prisma.backendAccessGrant.count({ where: { userId: s.id.opA } })).toBe(before);
    const current = (await call('admin', 'get', `/api/delegation/users/${s.id.opA}/backend-grants`)).body as { canCreateBackends: boolean; grants: Array<{ backendId: string; mode: string }> };
    const put = await call('admin', 'put', `/api/delegation/users/${s.id.opA}/backend-grants`, {
      canCreateBackends: current.canCreateBackends,
      grants: [...current.grants.map((g) => ({ backendId: g.backendId, mode: g.mode })), ...rows.map((r) => ({ backendId: r.backendId, mode: r.suggestedMode }))],
    });
    expect(put.status).toBe(200);
    expect(mine((await call('admin', 'get', url('opA'))).body)).toEqual([]);
  });

  it('admin only: a delegate gets 403, a CLIENT is no target (409)', async () => {
    for (const who of ['opA', 'vwA', 'clA']) expect([who, (await call(who, 'get', url('opA'))).status]).toEqual([who, 403]);
    expect((await call('admin', 'get', url('clA'))).status).toBe(409);
  });
});
