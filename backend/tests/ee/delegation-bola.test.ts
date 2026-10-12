// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D1 — BOLA matrix, direct API calls against a REAL database (the some/every
 * exclusivity is a Prisma/SQL semantic: a mock would prove nothing). Two clients A and B,
 * the real gate, the real routers. Run with DELEGATION_DB_URL=postgresql://… (a throwaway
 * database); skipped elsewhere (CI has no Postgres service).
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `bola${Date.now()}`;
const RANDOM_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
type Ids = Record<string, string>;

describeRealDb('delegation BOLA matrix (two clients, real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Ids = {};

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.DELEGATION_ENABLED = 'true';
    prisma = (await import('../../src/config/database.js')).default;
    const { clientGate } = await import('../../src/ee/delegation/clientGate.js');
    const { devModeAuth } = await import('../../src/middleware/auth.js');
    const { PROTECTED_MOUNTS } = await import('../../src/routeTable.js');
    const delegationModule = await import('../../src/ee/delegation/delegationModule.js');
    (await import('../../src/eeRegistry.js')).registerDelegationHooks(delegationModule.delegation);
    await seed(prisma, id);
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const who = req.header('x-test-user');
      if (who) (req as unknown as { session: object }).session = { user: { id: who, dbUserId: who, email: `${who}@x.test`, localAuth: true } };
      next();
    });
    app.use(clientGate);
    for (const m of PROTECTED_MOUNTS) app.use(m.prefix, devModeAuth, m.router);
    for (const extra of delegationModule.protectedMounts) app.use(extra.prefix, devModeAuth, extra.router);
  }, 30_000); // seeding a real database under a full parallel run can exceed the 5 s default

  afterAll(async () => {
    if (!prisma) return;
    await prisma.serviceBackend.deleteMany({ where: { service: { name: { startsWith: T } } } });
    await prisma.route.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, parentId: { not: null } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
    delete process.env.DELEGATION_ENABLED;
  });

  const as = (user: 'A' | 'B' | 'ADMIN', path: string) => request(app).get(path).set('x-test-user', id[`user${user}`]);
  const ids = (body: Array<{ id: string }>) => body.map((x) => x.id).sort();
  const names = (body: Array<{ name?: string }>) => body.map((x) => x.name).filter((n) => n?.startsWith(T)).sort();

  it('lists of A = objects of A only (domains, routes, exclusive services/backends, archived)', async () => {
    expect(names((await as('A', '/api/domains').expect(200)).body)).toEqual([`${T}-da.test`]);
    expect(ids((await as('A', '/api/routes').expect(200)).body)).toEqual([id.rA1, id.rA2, id.rSharedA].sort());
    expect(ids((await as('A', '/api/services').expect(200)).body)).toEqual([id.sA]);
    expect(ids((await as('A', '/api/services/archived').expect(200)).body)).toEqual([id.sArchA]);
    expect(ids((await as('A', '/api/backends').expect(200)).body)).toEqual([id.bA]);
    expect(names((await as('B', '/api/domains').expect(200)).body)).toEqual([`${T}-db.test`]);
    expect(ids((await as('B', '/api/services').expect(200)).body)).toEqual([id.sB]);
    expect(ids((await as('B', '/api/backends').expect(200)).body)).toEqual([id.bB]);
  });

  it('a SHARED service/backend is invisible to both, even nested (route.service, service.backends)', async () => {
    const routes = (await as('A', '/api/routes').expect(200)).body as Array<{ id: string; service: { id: string; backends: Array<{ backendId: string }> } | null; basicAuth?: string }>;
    expect(routes.find((r) => r.id === id.rSharedA)?.service).toBeNull();
    const rA1 = routes.find((r) => r.id === id.rA1)!;
    expect(rA1.service?.id).toBe(id.sA);
    expect(rA1.service?.backends.map((b) => b.backendId)).toEqual([id.bA]); // bShared dropped
    const sA = (await as('A', `/api/services/${id.sA}`).expect(200)).body;
    expect(sA.backends.map((b: { backendId: string }) => b.backendId)).toEqual([id.bA]);
    for (const who of ['A', 'B'] as const) {
      await as(who, `/api/services/${id.sShared}`).expect(404);
      await as(who, `/api/backends/${id.bShared}`).expect(404);
      await as(who, `/api/backends/${id.bOfShared}`).expect(404);
      await as(who, `/api/services/${id.sNoRoute}`).expect(404);
    }
  });

  it('an id of B (or of nobody) requested by A → the SAME 404 as a missing id (no oracle)', async () => {
    const pairs: Array<[string, string]> = [
      [`/api/domains/${id.dB}`, `/api/domains/${RANDOM_ID}`], [`/api/routes/${id.rB1}`, `/api/routes/${RANDOM_ID}`],
      [`/api/services/${id.sB}`, `/api/services/${RANDOM_ID}`], [`/api/backends/${id.bB}`, `/api/backends/${RANDOM_ID}`],
      [`/api/traefik/instances/${id.iB}`, `/api/traefik/instances/${RANDOM_ID}`], [`/api/traefik/instances/${id.master}`, `/api/traefik/instances/${RANDOM_ID}`],
      [`/api/certificates/domain/${id.dB}/live`, `/api/certificates/domain/${RANDOM_ID}/live`],
    ];
    for (const [theirs, missing] of pairs) {
      const a = await as('A', theirs); const b = await as('A', missing);
      expect([theirs, a.status, a.body]).toEqual([theirs, 404, b.body]);
    }
  });

  it('a query parameter can never widen the perimeter', async () => {
    expect((await as('A', `/api/domains?traefikId=${id.iB}`).expect(200)).body).toEqual([]);
    expect((await as('A', `/api/routes?domainId=${id.dB}`).expect(200)).body).toEqual([]);
  });

  it('instances: own instance (no infra/secret fields) + the parent Master as a silhouette only', async () => {
    const list = (await as('A', '/api/traefik/instances').expect(200)).body as Array<Record<string, unknown>>;
    expect(list.map((i) => i.id).sort()).toEqual([id.iA, id.master].sort());
    expect(list.find((i) => i.id === id.master)).toEqual({ id: id.master, role: 'MASTER', silhouette: true });
    const mine = list.find((i) => i.id === id.iA)!;
    for (const k of ['customConfig', 'config', 'wafExclusions', 'dockerNetwork', 'externalNetworks']) expect(mine).not.toHaveProperty(k);
    const detail = (await as('A', `/api/traefik/instances/${id.iA}`).expect(200)).body;
    expect(detail.parent).toEqual({ id: id.master, role: 'MASTER', silhouette: true });
    expect(detail).not.toHaveProperty('customConfig');
    expect(JSON.stringify(detail)).not.toContain('S3CRET');
  });

  it('secrets of in-scope rows are not sent (route basicAuth, domain credentials, dynhost)', async () => {
    const all = JSON.stringify([(await as('A', '/api/routes')).body, (await as('A', `/api/domains/${id.dA}`)).body, (await as('A', '/api/domains')).body]);
    expect(all).not.toContain('S3CRET');
    expect(all).not.toContain('basicAuth');
  });

  it('endpoints NOT opened stay 403 for a client (preflight, config preview, settings, literal siblings, writes)', async () => {
    for (const p of [`/api/traefik/instances/${id.iA}/preflight`, `/api/traefik/instances/${id.iA}/config-preview`, '/api/settings', '/api/domains/unassigned', '/api/users']) {
      const r = await as('A', p);
      expect([p, r.status, r.body.code]).toEqual([p, 403, 'CLIENT_FORBIDDEN']);
    }
    const w = await request(app).delete(`/api/domains/${id.dA}`).set('x-test-user', id.userA);
    expect(w.status).toBe(403);
  });

  it('ADMIN is unchanged (scope null): sees both perimeters, shared objects and raw fields', async () => {
    expect(names((await as('ADMIN', '/api/domains').expect(200)).body)).toEqual([`${T}-da.test`, `${T}-db.test`]);
    const svc = ids((await as('ADMIN', '/api/services').expect(200)).body);
    for (const s of [id.sA, id.sB, id.sShared, id.sNoRoute]) expect(svc).toContain(s);
    expect(ids((await as('ADMIN', '/api/backends').expect(200)).body)).toEqual(expect.arrayContaining([id.bShared, id.bOfShared, id.bUnused]));
    expect((await as('ADMIN', `/api/traefik/instances/${id.iA}`).expect(200)).body.customConfig).toBe('S3CRET-config');
  });
});

async function seed(prisma: typeof import('../../src/config/database.js').default, id: Ids): Promise<void> {
  const inst = (name: string, role: 'MASTER' | 'DISPATCHER', parentId?: string, extra: object = {}) =>
    prisma.traefikInstance.create({ data: { name: `${T}-${name}`, containerName: `${T}-${name}`, role, parentId, ...extra } });
  id.master = (await inst('master', 'MASTER')).id;
  id.iA = (await inst('ia', 'DISPATCHER', id.master, { customConfig: 'S3CRET-config', externalNetworks: ['S3CRET-net'] })).id;
  id.iB = (await inst('ib', 'DISPATCHER', id.master)).id;
  const user = (k: string, role: 'CLIENT' | 'ADMIN') => prisma.user.create({ data: { email: `${T}-${k}@x.test`, role, status: 'ACTIVE' } });
  id.userA = (await user('a', 'CLIENT')).id; id.userB = (await user('b', 'CLIENT')).id; id.userADMIN = (await user('admin', 'ADMIN')).id;
  await prisma.userInstanceGrant.createMany({ data: [{ userId: id.userA, traefikId: id.iA }, { userId: id.userB, traefikId: id.iB }] });
  id.dA = (await prisma.domain.create({ data: { name: `${T}-da.test`, traefikId: id.iA } })).id;
  id.dB = (await prisma.domain.create({ data: { name: `${T}-db.test`, traefikId: id.iB } })).id;
  const svc = (k: string, archived = false) => prisma.service.create({ data: { name: `${T}-${k}`, archivedAt: archived ? new Date() : null } });
  for (const k of ['sA', 'sB', 'sShared', 'sNoRoute']) id[k] = (await svc(k)).id;
  id.sArchA = (await svc('sArchA', true)).id;
  const route = (k: string, domainId: string, serviceId: string, extra: object = {}) =>
    prisma.route.create({ data: { name: `${T}-${k}`, domainId, serviceId, serviceUrl: 'http://x:1', subdomain: k.toLowerCase(), ...extra } });
  id.rA1 = (await route('rA1', id.dA, id.sA, { basicAuth: 'u:S3CRET-hash' })).id;
  id.rA2 = (await route('rA2', id.dA, id.sArchA)).id;
  id.rB1 = (await route('rB1', id.dB, id.sB)).id;
  id.rSharedA = (await route('rSharedA', id.dA, id.sShared)).id;
  id.rSharedB = (await route('rSharedB', id.dB, id.sShared)).id;
  const backend = (k: string) => prisma.backend.create({ data: { name: `${T}-${k}`, host: `${T}-${k}.host` } });
  for (const k of ['bA', 'bB', 'bShared', 'bOfShared', 'bUnused']) id[k] = (await backend(k)).id;
  await prisma.serviceBackend.createMany({ data: [
    { serviceId: id.sA, backendId: id.bA, port: 80 }, { serviceId: id.sA, backendId: id.bShared, port: 80 },
    { serviceId: id.sB, backendId: id.bB, port: 80 }, { serviceId: id.sB, backendId: id.bShared, port: 80 },
    { serviceId: id.sShared, backendId: id.bOfShared, port: 80 },
  ] });
}
