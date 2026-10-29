// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T3.1 — a deployment is ATTACHED to its domain (domainId), REAL database (DELEGATION_DB_URL; skipped otherwise):
 *  - every write sets domainId by lot T1's rule (most specific domain; a wildcard counts as its base), or checks the
 *    requested one; names spread over two domains, or not belonging to the requested one → 400;
 *  - a domain already attached (an active agent, or a revoked one's leftover row) → 409 DOMAIN_TAKEN, never a crash;
 *  - coverage is read from domainId; a legacy row without one (pre-T3.1) still covers by its names;
 *  - admin only: any other role, a delegated account included → 403 ADMIN_ONLY;
 *  - lot T3.3a (option D): a revoked agent's row keeps its domain — no double after a re-enrollment; deleting that row
 *    frees the domain, the agent's identity stays.
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

let role = 'ADMIN';
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({
  isOnline: () => false, send: () => false, cut: () => {}, attach: () => {}, sealRecipient: () => null, pushConfig: async () => false, agentHealth: () => 'offline',
}));
jest.unstable_mockModule('../../src/ee/agent/centralService.js', () => ({ reconcileCentral: async () => {}, pushCertificates: async () => 0, startCentralTick: () => {} }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `t3a${Date.now()}`;

describeRealDb('lot T3.1 — deployment attached to its domain (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const n = (s: string) => `${s}.${T}.example.com`;
  const dep = (names: string[], over: Record<string, unknown> = {}) => ({ names, certPath: '/etc/ssl/a.crt', keyPath: '/etc/ssl/a.key', reloadKind: 'NONE', ...over });
  const post = (agent: string, body: object) => supertest(app).post(`/api/agent/agents/${id[agent]}/deployments`).send(body);
  const domainOf = async (depId: string) => (await prisma.agentDeployment.findUnique({ where: { id: depId }, select: { domainId: true } }))?.domainId;
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const admin = (await import('../../src/ee/agent/agentAdminRoutes.js')).default;
    const ops = (await import('../../src/ee/agent/agentOpsRoutes.js')).default;
    app = express(); app.use(express.json()); app.use('/api/agent', admin); app.use('/api/agent', ops);
    for (const [k, name] of [['root', `${T}.example.com`], ['api', n('api')], ['oth', `${T}-o.example.com`], ['free', `${T}-f.example.com`], ['old', `${T}-old.example.com`]]) {
      id[k] = (await prisma.domain.create({ data: { name } })).id;
    }
    const all = ['root', 'api', 'oth', 'free', 'old'].map((k) => ({ domainId: id[k] }));
    const b1 = await prisma.backend.create({ data: { name: `${T}-b1`, host: `${T}.b1.lan` } });
    const b2 = await prisma.backend.create({ data: { name: `${T}-b2`, host: `${T}.b2.lan` } });
    const b3 = await prisma.backend.create({ data: { name: `${T}-b3`, host: `${T}.b3.lan` } });
    id.a1 = (await prisma.certConsumer.create({ data: { name: `${T}-a1`, tokenHash: 'x', backendId: b1.id, domains: { create: all } } })).id;
    id.a2 = (await prisma.certConsumer.create({ data: { name: `${T}-a2`, tokenHash: 'y', backendId: b2.id, domains: { create: all } } })).id;
    id.rev = (await prisma.certConsumer.create({ data: { name: `${T}-rev`, tokenHash: 'z', backendId: b3.id, revokedAt: new Date(), domains: { create: all } } })).id;
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.$disconnect();
  });

  it('creation sets domainId: simple, nested (the most specific domain), wildcard (its base)', async () => {
    const simple = await post('a1', dep([`www.${T}.example.com`, `${T}.example.com`]));
    expect(simple.status).toBe(201); expect(await domainOf(simple.body.id)).toBe(id.root);
    const nested = await post('a1', dep([n('x.api')]));
    expect(nested.status).toBe(201); expect(await domainOf(nested.body.id)).toBe(id.api);
    const wild = await post('a1', dep([`*.${T}-o.example.com`], { domainId: id.oth }));
    expect(wild.status).toBe(201); expect(await domainOf(wild.body.id)).toBe(id.oth);
    id.simple = simple.body.id; id.wild = wild.body.id;
  });

  it('names over two domains, or outside the requested domain → 400; nothing written', async () => {
    const before = await prisma.agentDeployment.count({ where: { consumerId: id.a2 } });
    expect((await post('a2', dep([`a.${T}-f.example.com`, `b.${T}-old.example.com`]))).status).toBe(400);
    expect((await post('a2', dep([`a.${T}-f.example.com`], { domainId: id.old }))).status).toBe(400);
    expect(await prisma.agentDeployment.count({ where: { consumerId: id.a2 } })).toBe(before);
  });

  it('a domain already attached → 409 DOMAIN_TAKEN (another active agent, or a revoked agent\'s leftover row)', async () => {
    const r = await post('a2', dep([`m.${T}.example.com`]));
    expect([r.status, r.body.code]).toEqual([409, 'DOMAIN_TAKEN']);
    expect(r.body.error).toContain(`${T}-a1`);
    await prisma.agentDeployment.create({ data: { consumerId: id.rev, domainId: id.free, names: [`a.${T}-f.example.com`], certPath: '/c', keyPath: '/k' } });
    const g = await post('a2', dep([`b.${T}-f.example.com`]));
    expect([g.status, g.body.code]).toEqual([409, 'DOMAIN_TAKEN']);
    expect(g.body.error).toContain('revoked');
    // moving an attached deployment onto a taken domain is refused as well; re-saving onto its own domain is not
    const put = (body: object) => supertest(app).put(`/api/agent/agents/${id.a1}/deployments/${id.wild}`).send(body);
    expect((await put(dep([`z.${T}.example.com`]))).body.code).toBe('DOMAIN_TAKEN');
    expect((await put(dep([`y.${T}-o.example.com`]))).status).toBe(200);
  });

  it('coverage reads domainId; a legacy row without domainId still covers by its names', async () => {
    await prisma.agentDeployment.create({ data: { consumerId: id.a2, names: [`l.${T}-old.example.com`], certPath: '/c', keyPath: '/k' } }); // legacy: no domainId
    await prisma.agentDeployment.deleteMany({ where: { consumerId: id.rev } }); // frees the domain the revoked agent held
    await prisma.agentDeployment.update({ where: { id: id.simple }, data: { domainId: id.free } }); // the link wins over the names
    const cov = (await supertest(app).get('/api/agent/domain-coverage')).body;
    const deps = (k: string) => (cov[id[k]] ?? []).map((c: { names: string[] }) => [...c.names].sort()); // stored normalized (order not pinned)
    expect(deps('free')).toEqual([[`${T}.example.com`, `www.${T}.example.com`].sort()]);
    expect(deps('root')).toEqual([]);
    expect(deps('old')).toEqual([[`l.${T}-old.example.com`]]);
  });

  it('any other role — a delegated account included — → 403 ADMIN_ONLY on every write', async () => {
    for (const who of ['OPERATOR', 'VIEWER', 'CLIENT']) {
      role = who;
      const res = [await post('a2', dep([`q.${T}-f.example.com`])), await supertest(app).put(`/api/agent/agents/${id.a1}/deployments/${id.wild}`).send(dep([`q.${T}-o.example.com`])),
        await supertest(app).delete(`/api/agent/agents/${id.a1}/deployments/${id.wild}`)];
      for (const r of res) expect([who, r.status, r.body.code]).toEqual([who, 403, 'ADMIN_ONLY']);
    }
    role = 'ADMIN';
  });

  it('T3.3a: revoked G keeps X (H refused), re-enrolled G gets X back without conflict; deleting G\'s row frees X, G stays', async () => {
    const x = (await prisma.domain.create({ data: { name: `${T}-x.example.com` } })).id;
    const mk = async (k: string) => {
      const b = await prisma.backend.create({ data: { name: `${T}-${k}`, host: `${T}.${k}.lan` } });
      return (await prisma.certConsumer.create({ data: { name: `${T}-${k}`, tokenHash: k, backendId: b.id, domains: { create: [{ domainId: x }] } } })).id;
    };
    id.g = await mk('g'); id.h = await mk('h');
    const xName = `${T}-x.example.com`;
    const g = await post('g', dep([xName]));
    expect(g.status).toBe(201);
    expect((await supertest(app).post(`/api/agent/agents/${id.g}/revoke`)).status).toBe(200);
    const refused = await post('h', dep([xName]));
    expect([refused.status, refused.body.code]).toEqual([409, 'DOMAIN_TAKEN']);
    // re-enrollment lifts the revocation (registrationService: revokedAt → null): G's row is X's again, no second holder
    await prisma.certConsumer.update({ where: { id: id.g }, data: { revokedAt: null } });
    const cov = (await supertest(app).get(`/api/agent/domain-coverage/${x}`)).body as Array<{ agent: { id: string } }>;
    expect(cov.map((c) => c.agent.id)).toEqual([id.g]);
    expect(await prisma.agentDeployment.count({ where: { domainId: x } })).toBe(1);
    // revoked again, then its row deleted (the « free the domain » gesture = the existing DELETE): X is free, G stays
    await supertest(app).post(`/api/agent/agents/${id.g}/revoke`);
    expect((await supertest(app).delete(`/api/agent/agents/${id.g}/deployments/${g.body.id}`)).status).toBe(204);
    expect((await post('h', dep([xName]))).status).toBe(201);
    expect(await prisma.certConsumer.count({ where: { id: id.g } })).toBe(1);
  });
});
