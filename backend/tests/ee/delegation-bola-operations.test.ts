// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D3 — BOLA matrix for OPERATIONS, direct API calls, REAL database (container
 * actions mocked and COUNTED). A client restarts / recreates its own container and checks its
 * own service; on any other target — another client's container, the Master (even granted),
 * a missing id, a shared or foreign service — it gets the same 404 and NO action fires (0
 * Docker call, service never touched). Run with DELEGATION_DB_URL=postgresql://… (throwaway DB).
 */
import { describe, it, expect, jest, beforeAll, beforeEach, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `ops${Date.now()}`;
const RANDOM_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
const id: Record<string, string> = {};

const restartInstance = jest.fn(async () => ({ success: true as const }));
const startUpdateJob = jest.fn((instanceId: string) => ({ jobId: `job-${instanceId}`, status: 'started' }));
jest.unstable_mockModule('../../src/services/traefik/containerRestart.js', () => ({ restartInstance }));
jest.unstable_mockModule('../../src/services/containerUpdate/updateWorker.js', () => ({ startUpdateJob }));
const dockerCalls = () => restartInstance.mock.calls.length + startUpdateJob.mock.calls.length;

describeRealDb('delegation BOLA matrix — operations (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.DELEGATION_ENABLED = 'true';
    prisma = (await import('../../src/config/database.js')).default;
    const { clientGate } = await import('../../src/ee/delegation/clientGate.js');
    const { devModeAuth } = await import('../../src/middleware/auth.js');
    const { PROTECTED_MOUNTS } = await import('../../src/routeTable.js');
    const delegationModule = await import('../../src/ee/delegation/delegationModule.js');
    (await import('../../src/eeRegistry.js')).registerDelegationHooks(delegationModule.delegation);
    const inst = (k: string, role: 'MASTER' | 'DISPATCHER', parentId?: string) =>
      prisma.traefikInstance.create({ data: { name: `${T}-${k}`, containerName: `${T}-${k}`, role, parentId } });
    id.master = (await inst('master', 'MASTER')).id;
    id.iA = (await inst('ia', 'DISPATCHER', id.master)).id;
    id.iB = (await inst('ib', 'DISPATCHER', id.master)).id;
    for (const [k, role] of [['A', 'CLIENT'], ['B', 'CLIENT'], ['C', 'CLIENT'], ['ADMIN', 'ADMIN']] as const) {
      id[`user${k}`] = (await prisma.user.create({ data: { email: `${T}-${k.toLowerCase()}@x.test`, role, status: 'ACTIVE' } })).id;
    }
    await prisma.userInstanceGrant.createMany({ data: [{ userId: id.userA, traefikId: id.iA }, { userId: id.userB, traefikId: id.iB }, { userId: id.userC, traefikId: id.master }] });
    id.dA = (await prisma.domain.create({ data: { name: `${T}-a.test`, traefikId: id.iA } })).id;
    id.dB = (await prisma.domain.create({ data: { name: `${T}-b.test`, traefikId: id.iB } })).id;
    for (const k of ['sA', 'sB', 'sShared']) id[k] = (await prisma.service.create({ data: { name: `${T}-${k}` } })).id;
    const route = (k: string, domainId: string, serviceId: string) => prisma.route.create({ data: { name: `${T}-${k}`, domainId, serviceId, serviceUrl: 'http://x:1', subdomain: k.toLowerCase() } });
    await route('rA', id.dA, id.sA); await route('rB', id.dB, id.sB);
    await route('rSA', id.dA, id.sShared); await route('rSB', id.dB, id.sShared);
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

  beforeEach(() => { restartInstance.mockClear(); startUpdateJob.mockClear(); });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.route.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, parentId: { not: null } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
    delete process.env.DELEGATION_ENABLED;
  });

  const post = (who: 'A' | 'B' | 'C' | 'ADMIN', path: string, body?: object) => request(app).post(path).set('x-test-user', id[`user${who}`]).send(body ?? {});
  const checkedAt = async (sid: string) => (await prisma.service.findUnique({ where: { id: sid }, select: { lastCheckedAt: true } }))!.lastCheckedAt;

  it('A restarts and recreates ITS container (the action fires once each)', async () => {
    expect((await post('A', `/api/traefik/instances/${id.iA}/restart`)).status).toBe(200);
    expect(restartInstance).toHaveBeenCalledWith(id.iA);
    const r = await post('A', `/api/traefik/instances/${id.iA}/recreate`);
    expect([r.status, r.body.jobId]).toEqual([202, `job-${id.iA}`]);
    expect(startUpdateJob).toHaveBeenCalledWith(id.iA, `${T}-ia`, 'recreate');
    expect(dockerCalls()).toBe(2);
  });

  it('B\'s container, the Master, a missing id → the same 404 and ZERO Docker call', async () => {
    for (const target of [id.iB, id.master, RANDOM_ID]) {
      for (const op of ['restart', 'recreate']) {
        const r = await post('A', `/api/traefik/instances/${target}/${op}`);
        expect([op, r.status, r.body]).toEqual([op, 404, { error: 'Instance not found' }]);
      }
    }
    expect(dockerCalls()).toBe(0);
  });

  it('even a client GRANTED the Master cannot operate it (404, zero Docker call)', async () => {
    for (const op of ['restart', 'recreate']) expect((await post('C', `/api/traefik/instances/${id.master}/${op}`)).status).toBe(404);
    expect(dockerCalls()).toBe(0);
  });

  it('health-check: own service runs; another client\'s, a SHARED one, a missing id → 404 and the service is never touched', async () => {
    const own = await post('A', `/api/services/${id.sA}/health`);
    expect(own.status).toBe(200);
    expect(await checkedAt(id.sA)).not.toBeNull();
    for (const sid of [id.sB, id.sShared, RANDOM_ID]) {
      const r = await post('A', `/api/services/${sid}/health`);
      expect([r.status, r.body]).toEqual([404, { error: 'Service not found' }]);
    }
    expect(await checkedAt(id.sB)).toBeNull();
    expect(await checkedAt(id.sShared)).toBeNull();
  });

  it('still forbidden (403, no action): stop/start/deploy/update, global and fleet operations, creation, deletion, writes', async () => {
    const forbidden: Array<[string, string]> = [
      ['post', `/api/traefik/instances/${id.iA}/stop`], ['post', `/api/traefik/instances/${id.iA}/start`],
      ['post', `/api/traefik/instances/${id.iA}/deploy`], ['post', `/api/traefik/instances/${id.iA}/update`],
      ['post', `/api/traefik/instances/${id.iA}/waf/redeploy`], ['post', '/api/services/health/all'],
      ['post', `/api/services/${id.sA}/backends/health`], ['post', `/api/services/${id.sA}/tls-probe`], ['post', '/api/container-updates/check'],
      ['post', '/api/traefik/instances'], ['delete', `/api/traefik/instances/${id.iA}`],
      ['post', '/api/domains'], ['delete', `/api/domains/${id.dA}`], ['put', `/api/services/${id.sA}`], ['post', '/api/services'],
    ];
    for (const [m, p] of forbidden) {
      const r = await (request(app) as unknown as Record<string, (u: string) => request.Test>)[m](p).set('x-test-user', id.userA).send({});
      expect([m, p, r.status, r.body.code]).toEqual([m, p, 403, 'CLIENT_FORBIDDEN']);
    }
    expect(dockerCalls()).toBe(0);
  });

  it('ADMIN unchanged (scope null): operates any container, the Master included', async () => {
    expect((await post('ADMIN', `/api/traefik/instances/${id.master}/restart`)).status).toBe(200);
    expect((await post('ADMIN', `/api/traefik/instances/${id.iB}/recreate`)).status).toBe(202);
    expect((await post('ADMIN', `/api/services/${id.sShared}/health`)).status).toBe(200);
    expect(dockerCalls()).toBe(2);
  });
});
