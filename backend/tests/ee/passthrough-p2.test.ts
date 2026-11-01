// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot passthrough (option B), P2 — PUT/GET /api/agent/routes/:routeId/passthrough, REAL database (DELEGATION_DB_URL;
 * skipped otherwise):
 *  - set on a valid host (the Master alone; a Dispatcher-terminated domain); cleared always, even when it would be refused;
 *  - refused BY NAME (409 PASSTHROUGH_BLOCKED + blockers), nothing written: WAF, no agent (none / revoked), no https
 *    junction to the agent's backend, a Dispatcher domain whose TLS ends at the Master, a standalone Dispatcher;
 *  - the termination state is only read: tlsTermination / tlsTerminationActive unchanged by every call;
 *  - BOLA: a viewer or a client — a delegated account included — → 403 AGENT_FORBIDDEN, nothing written; unknown id → 404.
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

let role = 'ADMIN';
const applied: string[] = [];
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async (id: string) => { applied.push(id); } } }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `ptp2${Date.now()}`;

describeRealDb('lot passthrough P2 — the matrix at the API (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const put = (r: string, enabled: boolean) => supertest(app).put(`/api/agent/routes/${id[r]}/passthrough`).send({ enabled });
  const flag = async (r: string) => (await prisma.route.findUnique({ where: { id: id[r] }, select: { tlsPassthrough: true } }))?.tlsPassthrough;
  const termination = async () => prisma.domain.findMany({ where: { name: { contains: T } }, select: { name: true, tlsTermination: true, tlsTerminationActive: true }, orderBy: { name: 'asc' } });

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    app = express(); app.use(express.json()); app.use('/api/agent', (await import('../../src/ee/agent/passthroughRoutes.js')).default);
    const master = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER' } });
    const solo = await prisma.traefikInstance.create({ data: { name: `${T}-s`, containerName: `${T}-s`, role: 'DISPATCHER' } }); // standalone: no Master
    const disp = await prisma.traefikInstance.create({ data: { name: `${T}-d`, containerName: `${T}-d`, role: 'DISPATCHER', parentId: master.id } });
    id.master = master.id;
    const b1 = await prisma.backend.create({ data: { name: `${T}-b1`, host: `${T}.b1.lan` } });
    const b2 = await prisma.backend.create({ data: { name: `${T}-b2`, host: `${T}.b2.lan` } });
    const agent = await prisma.certConsumer.create({ data: { name: `${T}-a1`, tokenHash: 'x', backendId: b1.id } });
    const b3 = await prisma.backend.create({ data: { name: `${T}-b3`, host: `${T}.b3.lan` } }); // one agent per backend
    const revoked = await prisma.certConsumer.create({ data: { name: `${T}-rev`, tokenHash: 'y', backendId: b3.id, revokedAt: new Date() } });
    const svc = await prisma.service.create({ data: { name: `${T}-svc`, backends: { create: [{ backendId: b1.id, port: 443, protocol: 'https' }, { backendId: b3.id, port: 443, protocol: 'https' }] } } });
    const svcHttp = await prisma.service.create({ data: { name: `${T}-svch`, backends: { create: [{ backendId: b1.id, port: 80, protocol: 'http' }, { backendId: b2.id, port: 443, protocol: 'https' }] } } });
    const domains: Array<[string, Record<string, unknown>, string | null, string]> = [
      ['ok', { traefikId: master.id }, agent.id, svc.id],
      ['disp', { traefikId: disp.id, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' }, agent.id, svc.id],
      ['waf', { traefikId: master.id, wafEnabled: true }, agent.id, svc.id],
      ['noag', { traefikId: master.id }, null, svc.id],
      ['rev', { traefikId: master.id }, revoked.id, svc.id],
      ['nojn', { traefikId: master.id }, agent.id, svcHttp.id],
      ['mod', { traefikId: disp.id }, agent.id, svc.id],
      ['solo', { traefikId: solo.id, tlsTermination: 'DISPATCHER' }, agent.id, svc.id],
    ];
    for (const [k, data, consumerId, serviceId] of domains) {
      const d = await prisma.domain.create({ data: { name: `${k}.${T}.example.com`, certificateType: 'LETSENCRYPT', ...data } });
      if (consumerId) await prisma.agentDeployment.create({ data: { consumerId, domainId: d.id, names: [`nas.${k}.${T}.example.com`], certPath: '/c', keyPath: '/k' } });
      id[k] = (await prisma.route.create({ data: { name: `${T}-${k}`, domainId: d.id, serviceId, subdomain: 'nas', serviceUrl: 'https://x:443' } })).id;
    }
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, role: 'DISPATCHER' } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('valid: set on a host of the Master alone and of a Dispatcher-terminated domain; the instance regenerated; cleared', async () => {
    const before = await termination();
    for (const k of ['ok', 'disp']) {
      const r = await put(k, true);
      expect([k, r.status, r.body.tlsPassthrough]).toEqual([k, 200, true]);
      expect(await flag(k)).toBe(true);
    }
    expect(applied).toContain(id.master);
    expect((await put('ok', false)).body.tlsPassthrough).toBe(false);
    expect(await flag('ok')).toBe(false);
    expect(await termination()).toEqual(before); // only READ: tlsTermination / tlsTerminationActive untouched
  });

  it.each([
    ['waf', 'WAF'], ['noag', 'NO_AGENT'], ['rev', 'NO_AGENT'], ['nojn', 'NO_HTTPS_JUNCTION'], ['mod', 'MASTER_ON_DISPATCHER'], ['solo', 'STANDALONE_DISPATCHER'],
  ])('refused by name (%s → %s), nothing written', async (k, code) => {
    const r = await put(k, true);
    expect([r.status, r.body.code, r.body.blockers]).toEqual([409, 'PASSTHROUGH_BLOCKED', [code]]);
    expect(r.body.error).toMatch(/^Passthrough refused: /);
    expect(await flag(k)).toBe(false);
    const g = await supertest(app).get(`/api/agent/routes/${id[k]}/passthrough`);
    expect([g.status, g.body]).toEqual([200, { tlsPassthrough: false, blockers: [code] }]);
  });

  it('clearing is always allowed, even on a host the matrix would refuse', async () => {
    await prisma.route.update({ where: { id: id.waf }, data: { tlsPassthrough: true } }); // a state that drifted (WAF turned on later)
    expect((await put('waf', false)).status).toBe(200);
    expect(await flag('waf')).toBe(false);
  });

  it('BOLA: a viewer or a client — a delegated account included — → 403 AGENT_FORBIDDEN on read and write, nothing written', async () => {
    for (const who of ['VIEWER', 'CLIENT']) { // lot T6b: a global OPERATOR is like an admin, a scoped one under the 1:1 rule (agent-t6b-bola)
      role = who;
      const res = [await put('ok', true), await supertest(app).get(`/api/agent/routes/${id.ok}/passthrough`)];
      for (const r of res) expect([who, r.status, r.body.code]).toEqual([who, 403, 'AGENT_FORBIDDEN']);
    }
    role = 'ADMIN';
    expect(await flag('ok')).toBe(false);
  });

  it('an unknown or malformed id → 404, never a crash; a malformed body → 400', async () => {
    expect((await supertest(app).put('/api/agent/routes/22222222-2222-4222-8222-222222222222/passthrough').send({ enabled: true })).status).toBe(404);
    expect((await supertest(app).put('/api/agent/routes/not-a-uuid/passthrough').send({ enabled: true })).status).toBe(404);
    expect((await supertest(app).get('/api/agent/routes/not-a-uuid/passthrough')).status).toBe(404);
    expect((await supertest(app).put(`/api/agent/routes/${id.ok}/passthrough`).send({ enabled: true, tlsTermination: 'BACKEND' })).status).toBe(400);
  });
});
