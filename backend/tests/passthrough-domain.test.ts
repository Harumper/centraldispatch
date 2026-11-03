// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 1 of the agent's removal — the « Backend » termination of a domain, AGENT-FREE, REAL database (DELEGATION_DB_URL;
 * skipped otherwise): GET/PUT /api/domains/:id/passthrough set the flag on ALL the domain's live HTTP routes or none;
 * refused, each blocked host NAMED (no https junction, WAF, a Dispatcher terminating at the Master…), nothing written;
 * clearing always allowed; ADMIN only (403 ADMIN_ONLY); an unknown / malformed id → 404. No agent row anywhere.
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from './helpers/realDb.js';

let role = 'ADMIN';
const applied: string[] = [];
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, n: () => void) => n(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async (id: string) => { applied.push(id); } } }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `pd${Date.now()}`;

describeRealDb('lot 1 — the Backend termination of a domain, agent-free (real database)', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const put = (d: string, enabled: boolean) => supertest(app).put(`/api/domains/${id[d]}/passthrough`).send({ enabled });
  const flags = async (d: string) => (await prisma.route.findMany({ where: { domainId: id[d] }, select: { tlsPassthrough: true }, orderBy: { name: 'asc' } })).map((r) => r.tlsPassthrough);

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
    app = express(); app.use(express.json()); app.use('/api/domains', (await import('../src/routes/domains/passthrough.js')).default);
    const master = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER' } });
    const b = await prisma.backend.create({ data: { name: `${T}-b`, host: `${T}.b.lan` } });
    const tls = await prisma.service.create({ data: { name: `${T}-tls`, backends: { create: [{ backendId: b.id, port: 443, protocol: 'https' }] } } });
    const plain = await prisma.service.create({ data: { name: `${T}-plain`, backends: { create: [{ backendId: b.id, port: 80, protocol: 'http' }] } } });
    const domain = async (k: string, routes: Array<[string, string]>, over: Record<string, unknown> = {}) => {
      id[k] = (await prisma.domain.create({ data: { name: `${k}.${T}.example.com`, traefikId: master.id, certificateType: 'LETSENCRYPT', ...over } })).id;
      for (const [sub, svc] of routes) await prisma.route.create({ data: { name: `${T}-${k}-${sub}`, domainId: id[k], serviceId: svc === 'tls' ? tls.id : plain.id, subdomain: sub, serviceUrl: 'https://x:443' } });
    };
    await domain('ok', [['a', 'tls'], ['b', 'tls']]);
    await domain('mixed', [['a', 'tls'], ['b', 'plain']]);
    await domain('waf', [['a', 'tls']], { wafEnabled: true });
    await domain('empty', []);
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('every host passes (an https junction each): ALL flagged, the instance regenerated; cleared → none — no agent anywhere', async () => {
    expect(await prisma.agentDeployment.count({ where: { domain: { name: { contains: T } } } })).toBe(0);
    const r = await put('ok', true);
    expect([r.status, r.body.enabled, r.body.partial]).toEqual([200, true, false]);
    expect(await flags('ok')).toEqual([true, true]);
    expect(applied.length).toBeGreaterThan(0);
    expect((await put('ok', false)).body.enabled).toBe(false);
    expect(await flags('ok')).toEqual([false, false]);
  });

  it('one host without an https junction → 409 PASSTHROUGH_BLOCKED, that host NAMED with its blocker, nothing written', async () => {
    const r = await put('mixed', true);
    expect([r.status, r.body.code]).toEqual([409, 'PASSTHROUGH_BLOCKED']);
    expect(r.body.hosts).toEqual([expect.objectContaining({ host: `b.mixed.${T}.example.com`, blockers: ['NO_HTTPS_JUNCTION'] })]);
    expect(await flags('mixed')).toEqual([false, false]);
    const g = await supertest(app).get(`/api/domains/${id.mixed}/passthrough`);
    expect(g.body.hosts.map((h: { blockers: string[] }) => h.blockers)).toEqual([[], ['NO_HTTPS_JUNCTION']]);
  });

  it('the WAF on → refused by name; no HTTP host → 409 NO_HOST; clearing a refused domain is still allowed', async () => {
    const w = await put('waf', true);
    expect([w.status, w.body.hosts[0].blockers]).toEqual([409, ['WAF']]);
    expect([(await put('empty', true)).status, (await put('empty', true)).body.code]).toEqual([409, 'NO_HOST']);
    await prisma.route.updateMany({ where: { domainId: id.waf }, data: { tlsPassthrough: true } }); // a state that drifted
    expect((await put('waf', false)).status).toBe(200);
    expect(await flags('waf')).toEqual([false]);
  });

  it('ADMIN only: any other role → 403 ADMIN_ONLY on read and write, nothing written; unknown / malformed id → 404', async () => {
    for (const who of ['OPERATOR', 'VIEWER', 'CLIENT']) {
      role = who;
      for (const r of [await put('ok', true), await supertest(app).get(`/api/domains/${id.ok}/passthrough`)]) expect([who, r.status, r.body.code]).toEqual([who, 403, 'ADMIN_ONLY']);
    }
    role = 'ADMIN';
    expect(await flags('ok')).toEqual([false, false]);
    expect((await supertest(app).put('/api/domains/22222222-2222-4222-8222-222222222222/passthrough').send({ enabled: true })).status).toBe(404);
    expect((await supertest(app).get('/api/domains/not-a-uuid/passthrough')).status).toBe(404);
  });
});
