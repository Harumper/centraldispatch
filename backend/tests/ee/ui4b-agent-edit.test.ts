/**
 * Lot UI-4b — editing a backend certificate agent from the UI, REAL database (DELEGATION_DB_URL;
 * skipped otherwise): lot T6b — a viewer / client refused everywhere, reads included (403 AGENT_FORBIDDEN), a global
 * operator like an admin (a scoped one: tests/ee/agent-t6b-bola.test.ts); deployments created,
 * updated, deleted (a name outside the perimeter refused); narrowing the perimeter re-scopes at once —
 * the response and the agent's view name the deployments that fell outside (nothing issued nor pushed
 * for them any more, lot C3) — and the new config is pushed.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

let role = 'ADMIN';
const pushed: string[] = [];
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({
  isOnline: () => false, send: () => false, cut: () => {}, attach: () => {}, sealRecipient: () => null, // lot E1: the push's sealing key (offline here)
  pushConfig: async (id: string) => { pushed.push(id); return false; },
  agentHealth: () => 'offline',
}));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `ui4b${Date.now()}`;

describeRealDb('lot UI-4b — agent edition (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const dep = (names: string[]) => ({ names, certPath: '/etc/ssl/app.crt', keyPath: '/etc/ssl/app.key', reloadKind: 'DOCKER_RESTART', reloadTarget: 'app' });
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const routes = (await import('../../src/ee/agent/agentAdminRoutes.js')).default;
    const ops = (await import('../../src/ee/agent/agentOpsRoutes.js')).default;
    app = express(); app.use(express.json()); app.use('/api/agent', routes); app.use('/api/agent', ops);
    id.a = (await prisma.domain.create({ data: { name: `${T}-a.example.com` } })).id;
    id.b = (await prisma.domain.create({ data: { name: `${T}-b.example.com` } })).id;
    id.c = (await prisma.domain.create({ data: { name: `${T}-c.example.com` } })).id; // lot T3.1: one deployment per domain
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.web.lan` } });
    id.agent = (await prisma.certConsumer.create({ data: { name: `${T}-agent`, tokenHash: 'x', backendId: backend.id, domains: { create: [{ domainId: id.a }, { domainId: id.b }, { domainId: id.c }] } } })).id;
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('lot T6b — a viewer → 403 AGENT_FORBIDDEN on every write AND on reading; a global operator reads like an admin', async () => {
    role = 'VIEWER';
    const r = supertest(app); const a = `/api/agent/agents/${id.agent}`;
    for (const res of [await r.put(`${a}/domains`).send({ domainIds: [id.a] }), await r.post(`${a}/deployments`).send(dep([`${T}-a.example.com`])),
      await r.put(`${a}/deployments/x`).send(dep([`${T}-a.example.com`])), await r.delete(`${a}/deployments/x`), await r.post(`${a}/revoke`),
      await r.post(`${a}/update`).send({ version: '1.0.0' })]) {
      expect([res.status, res.body.code]).toEqual([403, 'AGENT_FORBIDDEN']);
    }
    expect([(await r.get(a)).status, (await r.get('/api/agent/agents')).status]).toEqual([403, 403]);
    role = 'OPERATOR'; // global (no scope): every agent, like an admin (decision 2)
    expect((await r.get(a)).status).toBe(200);
    role = 'ADMIN';
    expect((await r.put(`${a}/custody`).send({ custody: 'ISOLATED' })).status).toBe(404); // agents are CENTRAL only: no such route
  });

  it('deployments: created, updated, a name outside the perimeter refused, deleted — each pushed', async () => {
    const a = `/api/agent/agents/${id.agent}`;
    id.depA = (await supertest(app).post(`${a}/deployments`).send(dep([`app.${T}-a.example.com`])).expect(201)).body.id;
    id.depB = (await supertest(app).post(`${a}/deployments`).send(dep([`app.${T}-b.example.com`])).expect(201)).body.id;
    expect((await supertest(app).post(`${a}/deployments`).send(dep(['evil.example.org'])).expect(403)).body.code).toBe('OUT_OF_PERIMETER');
    const up = await supertest(app).put(`${a}/deployments/${id.depA}`).send({ ...dep([`app.${T}-a.example.com`]), reloadKind: 'SYSTEMD_RELOAD', reloadTarget: 'nginx.service' }).expect(200);
    expect([up.body.reloadKind, up.body.reloadTarget]).toEqual(['SYSTEMD_RELOAD', 'nginx.service']);
    expect((await supertest(app).post(`${a}/deployments`).send(dep([`tmp.${T}-a.example.com`])).expect(409)).body.code).toBe('DOMAIN_TAKEN'); // lot T3.1: one per domain
    const tmp = (await supertest(app).post(`${a}/deployments`).send(dep([`tmp.${T}-c.example.com`])).expect(201)).body.id;
    await supertest(app).delete(`${a}/deployments/${tmp}`).expect(204);
    expect(pushed.filter((p) => p === id.agent).length).toBeGreaterThanOrEqual(4);
  });

  it('narrowing the perimeter re-scopes at once: the deployments outside are named, in the response and in the agent\'s view', async () => {
    const a = `/api/agent/agents/${id.agent}`;
    const before = pushed.length;
    const r = await supertest(app).put(`${a}/domains`).send({ domainIds: [id.a] }).expect(200);
    expect(r.body).toEqual({ ok: true, outOfPerimeter: [id.depB] });
    expect(pushed.length).toBe(before + 1);
    const view = (await supertest(app).get(a).expect(200)).body as { domains: Array<{ id: string }>; agentDeployments: Array<{ id: string; outOfPerimeter: boolean }> };
    expect(view.domains.map((d) => d.id)).toEqual([id.a]);
    expect(Object.fromEntries(view.agentDeployments.map((d) => [d.id, d.outOfPerimeter]))).toEqual({ [id.depA]: false, [id.depB]: true });
  });
});
