// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6b — BOLA matrix of every agent route for a SCOPED operator, REAL database (DELEGATION_DB_URL; skipped otherwise),
 * through the REAL gate (clientGate + scopedAllowlist), the real roles and instance grants (no access mock):
 * its exclusive agent is managed like an admin would (read, enroll, perimeter, deployments, passthrough, revoke); another
 * account's agent and the agent of a SHARED backend answer 404 like a missing id, on read and on write, and nothing is
 * written; the domains a body names (perimeter, deployment) must be on its instances; lists show its agents only. A scoped
 * VIEWER is stopped by the gate on every agent route (the `agent` capability is an operator's).
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({
  isOnline: () => false, send: () => false, cut: () => {}, attach: () => {}, sealRecipient: () => null, pushConfig: async () => false, agentHealth: () => 'offline',
}));
jest.unstable_mockModule('../../src/ee/agent/centralService.js', () => ({ reconcileCentral: async () => {}, pushCertificates: async () => 0, startCentralTick: () => {} }));
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => {} } }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `t6b${Date.now()}`;

describeRealDb('lot T6b — a scoped operator on the agent routes (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const dn = (k: string) => `${k}.${T}.example.com`;
  const dep = (k: string, domainId?: string) => ({ names: [dn(k)], certPath: '/etc/ssl/a.crt', keyPath: '/etc/ssl/a.key', reloadKind: 'NONE', ...(domainId ? { domainId } : {}) });
  let as = 'op';
  const r = () => { const t = supertest(app); const h = (x: ReturnType<typeof t.get>) => x.set('x-test-user', id[as]); return { get: (u: string) => h(t.get(u)), post: (u: string) => h(t.post(u)), put: (u: string) => h(t.put(u)), delete: (u: string) => h(t.delete(u)) }; };

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    process.env.DELEGATION_ENABLED = 'true';
    const { clientGate } = await import('../../src/ee/delegation/clientGate.js');
    const { devModeAuth } = await import('../../src/middleware/auth.js');
    const delegationModule = await import('../../src/ee/delegation/delegationModule.js');
    (await import('../../src/eeRegistry.js')).registerDelegationHooks(delegationModule.delegation);
    app = express(); app.use(express.json());
    app.use((req, _res, next) => {
      const u = req.header('x-test-user');
      if (u) (req as unknown as { session: object }).session = { user: { id: u, dbUserId: u, email: `${u}@x.test`, localAuth: true } };
      next();
    });
    app.use(clientGate);
    for (const m of ['agentAdminRoutes', 'agentOpsRoutes', 'passthroughRoutes']) app.use('/api/agent', devModeAuth, (await import(`../../src/ee/agent/${m}.js`)).default);
    for (const [k, role] of [['op', 'OPERATOR'], ['other', 'OPERATOR'], ['viewer', 'VIEWER']]) id[k] = (await prisma.user.create({ data: { email: `${k}@${T}.test`, role: role as never, status: 'ACTIVE' } })).id;
    for (const k of ['i1', 'i2']) id[k] = (await prisma.traefikInstance.create({ data: { name: `${T}-${k}`, containerName: `${T}-${k}` } })).id;
    await prisma.userInstanceGrant.createMany({ data: [{ userId: id.op, traefikId: id.i1 }, { userId: id.other, traefikId: id.i2 }, { userId: id.viewer, traefikId: id.i1 }] });
    for (const [k, inst] of [['dmine', 'i1'], ['dfree', 'i1'], ['dshared', 'i1'], ['dother', 'i2']]) id[k] = (await prisma.domain.create({ data: { name: dn(k), traefikId: id[inst], certificateType: 'LETSENCRYPT' } })).id;
    const host = async (k: string, grants: Array<[string, string]>, domain: string) => {
      id[`b${k}`] = (await prisma.backend.create({ data: { name: `${T}-b${k}`, host: `${k}.${T}.lan`, accessGrants: { create: grants.map(([u, mode]) => ({ userId: id[u], mode: mode as never })) } } })).id;
      const svc = await prisma.service.create({ data: { name: `${T}-s${k}`, createdById: id.op, backends: { create: [{ backendId: id[`b${k}`], port: 443, protocol: 'https' }] } } });
      id[`r${k}`] = (await prisma.route.create({ data: { name: `${T}-r${k}`, domainId: id[domain], serviceId: svc.id, subdomain: 'nas', serviceUrl: 'https://x:443' } })).id;
      id[`a${k}`] = (await prisma.certConsumer.create({ data: { name: `${T}-a${k}`, tokenHash: k, backendId: id[`b${k}`], domains: { create: [{ domainId: id[domain] }] } } })).id;
      id[`dep${k}`] = (await prisma.agentDeployment.create({ data: { consumerId: id[`a${k}`], domainId: id[domain], names: [dn(domain)], certPath: '/c', keyPath: '/k' } })).id;
    };
    await host('mine', [['op', 'FULL']], 'dmine');
    await host('other', [['other', 'FULL']], 'dother');
    await host('shared', [['op', 'FULL'], ['other', 'LOCKED']], 'dshared');
  }, 30_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${T}.test` } } });
    await prisma.$disconnect();
  });

  it('reads: the list and the coverage show ITS agent only; another\'s / a shared backend\'s agent → 404', async () => {
    expect((await r().get('/api/agent/agents')).body.map((a: { id: string }) => a.id)).toEqual([id.amine]);
    expect(Object.keys((await r().get('/api/agent/domain-coverage')).body)).toEqual([id.dmine]);
    expect((await r().get(`/api/agent/domain-coverage/${id.dshared}`)).body).toEqual([]);
    expect([(await r().get(`/api/agent/agents/${id.amine}`)).status, (await r().get(`/api/agent/agents/${id.aother}`)).status, (await r().get(`/api/agent/agents/${id.ashared}`)).status]).toEqual([200, 404, 404]);
    expect((await r().get('/api/agent/releases')).status).toBe(200);
  });

  it('writes on another\'s or a shared backend\'s agent → 404 everywhere, nothing written', async () => {
    for (const k of ['other', 'shared']) {
      const a = `/api/agent/agents/${id[`a${k}`]}`;
      const res = [
        await r().post(`/api/agent/backends/${id[`b${k}`]}/registration`), await r().put(`${a}/domains`).send({ domainIds: [id.dmine] }),
        await r().post(`${a}/deployments`).send(dep('x.dfree', id.dfree)), await r().put(`${a}/deployments/${id[`dep${k}`]}`).send(dep(`d${k}`, id[`d${k}`])),
        await r().delete(`${a}/deployments/${id[`dep${k}`]}`), await r().post(`${a}/revoke`), await r().post(`${a}/update`).send({ version: '9.9.9' }),
        await r().get(`/api/agent/routes/${id[`r${k}`]}/passthrough`), await r().put(`/api/agent/routes/${id[`r${k}`]}/passthrough`).send({ enabled: true }),
      ];
      expect([k, res.map((x) => x.status)]).toEqual([k, Array(9).fill(404)]);
      const row = await prisma.certConsumer.findUniqueOrThrow({ where: { id: id[`a${k}`] }, select: { revokedAt: true, agentDeployments: { select: { id: true } }, domains: { select: { domainId: true } } } });
      expect(row).toEqual({ revokedAt: null, agentDeployments: [{ id: id[`dep${k}`] }], domains: [{ domainId: id[`d${k}`] }] });
    }
    expect(await prisma.route.count({ where: { id: { in: [id.rother, id.rshared] }, tlsPassthrough: true } })).toBe(0);
  });

  it('its own agent: perimeter and deployments only on ITS domains (the body\'s domains checked), passthrough read', async () => {
    const a = `/api/agent/agents/${id.amine}`;
    expect((await r().put(`${a}/domains`).send({ domainIds: [id.dmine, id.dfree] })).status).toBe(200);
    expect((await r().put(`${a}/domains`).send({ domainIds: [id.dmine, id.dother] })).status).toBe(404); // a domain of another instance
    expect((await r().post(`${a}/deployments`).send(dep('x.dfree'))).status).toBe(404); // a scoped operator names the domain
    expect((await r().post(`${a}/deployments`).send(dep('x.dother', id.dother))).status).toBe(404);
    const made = await r().post(`${a}/deployments`).send(dep('x.dfree', id.dfree));
    expect([made.status, made.body.domainId]).toEqual([201, id.dfree]);
    expect((await r().delete(`${a}/deployments/${made.body.id}`)).status).toBe(204);
    expect((await r().get(`/api/agent/routes/${id.rmine}/passthrough`)).status).toBe(200);
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: id.amine }, select: { domains: { select: { domainId: true }, orderBy: { domainId: 'asc' } } } })).domains.map((d) => d.domainId).sort()).toEqual([id.dmine, id.dfree].sort());
  });

  it('a scoped VIEWER: stopped by the gate on every agent route, its instance\'s agent included', async () => {
    as = 'viewer';
    const res = [await r().get('/api/agent/agents'), await r().get(`/api/agent/agents/${id.amine}`), await r().get('/api/agent/domain-coverage'),
      await r().post(`/api/agent/backends/${id.bmine}/registration`), await r().get(`/api/agent/routes/${id.rmine}/passthrough`)];
    as = 'op';
    expect(res.map((x) => x.status)).toEqual([403, 403, 403, 403, 403]);
  });

  it('its own agent: enroll (the command), then revoke — like an admin', async () => {
    const reg = await r().post(`/api/agent/backends/${id.bmine}/registration`);
    expect([reg.status, typeof reg.body.command]).toEqual([201, 'string']);
    expect((await r().post(`/api/agent/agents/${id.amine}/revoke`)).status).toBe(200);
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: id.amine } })).revokedAt).not.toBeNull();
  });
});
