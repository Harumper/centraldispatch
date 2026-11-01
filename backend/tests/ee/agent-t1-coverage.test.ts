// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T1 — « an agent covers this domain », READ-ONLY, REAL database (DELEGATION_DB_URL; skipped otherwise):
 *  - a deployment covers the domain it is attached to (domainId — lot T3.3b, NOT NULL; was derived from the names);
 *  - a revoked agent covers nothing; a domain no deployment covers → absent / [];
 *  - admin only: a viewer or a client (a delegated account included) → 403 AGENT_FORBIDDEN; nothing is written.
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
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `t1c${Date.now()}`;

describeRealDb('lot T1 — domain coverage (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const dep = (consumerId: string, domainId: string, names: string[]) => prisma.agentDeployment.create({ data: { consumerId, domainId, names, certPath: '/etc/ssl/a.crt', keyPath: '/etc/ssl/a.key' } });
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const ops = (await import('../../src/ee/agent/agentOpsRoutes.js')).default;
    app = express(); app.use(express.json()); app.use('/api/agent', ops);
    for (const [k, n] of [['d', `${T}.example.com`], ['api', `api.${T}.example.com`], ['other', `${T}-other.example.com`], ['empty', `${T}-empty.example.com`]]) {
      id[k] = (await prisma.domain.create({ data: { name: n } })).id;
    }
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.web.lan` } });
    const gone = await prisma.backend.create({ data: { name: `${T}-gone`, host: `${T}.gone.lan` } });
    id.agent = (await prisma.certConsumer.create({ data: { name: `${T}-agent`, tokenHash: 'x', backendId: backend.id } })).id;
    id.revoked = (await prisma.certConsumer.create({ data: { name: `${T}-revoked`, tokenHash: 'y', backendId: gone.id, revokedAt: new Date() } })).id;
    id.dep1 = (await dep(id.agent, id.d, [`www.${T}.example.com`])).id;
    id.depApi = (await dep(id.agent, id.api, [`x.api.${T}.example.com`])).id;
    id.dep2 = (await dep(id.agent, id.other, [`*.${T}-other.example.com`])).id;
    await dep(id.revoked, id.empty, [`old.${T}-empty.example.com`]); // a revoked agent's row covers nothing
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.$disconnect();
  });

  it('each domain gets the deployment attached to it (domainId, lot T3.3b) — revoked agents excluded', async () => {
    const res = await supertest(app).get('/api/agent/domain-coverage');
    expect(res.status).toBe(200);
    const pick = (k: string) => (res.body[id[k]] ?? []).map((c: { deploymentId: string; names: string[]; agent: { id: string }; backend: { name: string } }) => [c.deploymentId, c.names, c.agent.id, c.backend.name]);
    expect(pick('d')).toEqual([[id.dep1, [`www.${T}.example.com`], id.agent, `${T}-web`]]);
    expect(pick('api')).toEqual([[id.depApi, [`x.api.${T}.example.com`], id.agent, `${T}-web`]]);
    expect(pick('other')).toEqual([[id.dep2, [`*.${T}-other.example.com`], id.agent, `${T}-web`]]);
    expect(res.body[id.empty]).toBeUndefined();
  });

  it('one domain: its deployments, [] when none, 400 on a malformed id', async () => {
    const r = supertest(app);
    expect((await r.get(`/api/agent/domain-coverage/${id.d}`)).body.map((c: { deploymentId: string }) => c.deploymentId)).toEqual([id.dep1]);
    expect((await r.get(`/api/agent/domain-coverage/${id.empty}`)).body).toEqual([]);
    expect((await r.get('/api/agent/domain-coverage/not-a-uuid')).status).toBe(400);
  });

  it('a viewer or a client — a delegated account included — → 403 AGENT_FORBIDDEN', async () => {
    const r = supertest(app);
    for (const who of ['VIEWER', 'CLIENT']) { // lot T6b: a global OPERATOR is like an admin, a scoped one under the 1:1 rule (agent-t6b-bola)
      role = who;
      for (const res of [await r.get('/api/agent/domain-coverage'), await r.get(`/api/agent/domain-coverage/${id.d}`)]) expect([who, res.status, res.body.code]).toEqual([who, 403, 'AGENT_FORBIDDEN']);
    }
    role = 'ADMIN';
  });

  it('reading writes nothing: the domains (termination included) and deployments are unchanged', async () => {
    const snap = async () => JSON.stringify([
      await prisma.domain.findMany({ where: { name: { contains: T } }, orderBy: { name: 'asc' }, select: { id: true, updatedAt: true, tlsTermination: true, tlsTerminationActive: true } }),
      await prisma.agentDeployment.findMany({ where: { consumer: { name: { startsWith: T } } }, orderBy: { id: 'asc' }, select: { id: true, updatedAt: true, names: true } }),
    ]);
    const before = await snap();
    await supertest(app).get('/api/agent/domain-coverage');
    await supertest(app).get(`/api/agent/domain-coverage/${id.d}`);
    expect(await snap()).toBe(before);
  });
});
