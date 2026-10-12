/**
 * Lot UI-4a — the certificate consumers' administration, REAL database (DELEGATION_DB_URL; skipped
 * otherwise): reserved to an administrator (403 ADMIN_ONLY); create returns the secret ONCE (the list
 * never carries it nor its hash); the perimeter is edited; revoke marks it and cuts its live channel;
 * the broker's refusals outside a perimeter (audit traces, lot C2) are listed.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

let role = 'ADMIN';
const cuts: string[] = [];
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({ cut: (id: string) => { cuts.push(id); } }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `ui4a${Date.now()}`;

describeRealDb('lot UI-4a — certificate consumers (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const routes = (await import('../../src/ee/delegation/certBroker/consumerAdminRoutes.js')).default;
    app = express(); app.use(express.json()); app.use('/api/delegation', routes);
    id.a = (await prisma.domain.create({ data: { name: `${T}-a.example.com` } })).id;
    id.b = (await prisma.domain.create({ data: { name: `${T}-b.example.com` } })).id;
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.auditLog.deleteMany({ where: { resourceName: { startsWith: T } } });
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('any other role → 403 ADMIN_ONLY on every route', async () => {
    role = 'OPERATOR';
    const r = supertest(app);
    for (const res of [await r.get('/api/delegation/cert-consumers'), await r.get('/api/delegation/cert-consumers/refusals'), await r.post('/api/delegation/cert-consumers').send({ name: `${T}-x`, domainIds: [id.a] }),
      await r.put('/api/delegation/cert-consumers/x/domains').send({ domainIds: [id.a] }), await r.post('/api/delegation/cert-consumers/x/revoke'), await r.post('/api/delegation/cert-consumers/x/rotate')]) {
      expect([res.status, res.body.code]).toEqual([403, 'ADMIN_ONLY']);
    }
    expect(await prisma.certConsumer.count({ where: { name: { startsWith: T } } })).toBe(0);
    role = 'ADMIN';
  });

  it('create → the secret once (no-store); the list never carries it nor its hash; the perimeter edited', async () => {
    const created = await supertest(app).post('/api/delegation/cert-consumers').send({ name: `${T}-ci`, domainIds: [id.a] }).expect(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(created.body.password).toMatch(/.{20,}/);
    id.c = created.body.consumer.id;
    const list = (await supertest(app).get('/api/delegation/cert-consumers').expect(200)).body as Array<Record<string, unknown>>;
    const mine = list.find((c) => c.id === id.c)!;
    expect(mine).toMatchObject({ name: `${T}-ci`, custody: 'ISOLATED', revokedAt: null, backendId: null, domains: [{ id: id.a, name: `${T}-a.example.com` }] });
    expect(JSON.stringify(list)).not.toContain(created.body.password);
    expect(Object.keys(mine)).not.toEqual(expect.arrayContaining(['tokenHash']));
    const edited = await supertest(app).put(`/api/delegation/cert-consumers/${id.c}/domains`).send({ domainIds: [id.a, id.b] }).expect(200);
    expect(edited.body.domains.map((d: { id: string }) => d.id).sort()).toEqual([id.a, id.b].sort());
  });

  it('the broker\'s refusals outside the perimeter are listed', async () => {
    const { present } = await import('../../src/ee/delegation/certBroker/brokerService.js');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(present({ id: id.c, name: `${T}-ci`, custody: 'ISOLATED', domains: [`${T}-a.example.com`] }, { domain: 'evil.example.org', keyAuth: 'a'.repeat(43) + '.' + 'b'.repeat(43) })).rejects.toThrow();
    const refusals = (await supertest(app).get('/api/delegation/cert-consumers/refusals').expect(200)).body as Array<Record<string, string>>;
    expect(refusals.find((r) => r.resourceId === id.c)).toMatchObject({ resourceName: `${T}-ci`, message: 'cert broker: outside the perimeter: evil.example.org' });
  });

  it('revoke → marked revoked and its live channel cut', async () => {
    const r = await supertest(app).post(`/api/delegation/cert-consumers/${id.c}/revoke`).expect(200);
    expect(r.body.revokedAt).not.toBeNull();
    expect(cuts).toContain(id.c);
  });
});
