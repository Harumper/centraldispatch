// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D2 — BOLA matrix for OBSERVATION, direct API calls, REAL database (Docker reads
 * mocked). Clients A and B each own a dispatcher behind one Master; client C was (wrongly)
 * granted the Master itself. A client observes its own non-Master containers only; any other
 * id — B's, the Master, a missing one — is the same 404. ACME lines come from the issuing
 * Master but only those strictly about the client's own domain (B even owns a sub-domain of
 * A's domain). Run with DELEGATION_DB_URL=postgresql://… (throwaway DB); skipped elsewhere.
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `obs${Date.now()}`;
const RANDOM_ID = '5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01';
const id: Record<string, string> = {};
const A = `${T}-alpha.test`; const B = `${T}-beta.test`; const SHOP = `shop.${A}`;

const masterLines = () => [
  `legolib: [INFO] [${A}] acme: Obtaining bundled SAN certificate`,
  `legolib: [INFO] [${B}] acme: Obtaining bundled SAN certificate`,
  `acme: error for *.${SHOP}: rateLimited`,
  `Unable to obtain ACME certificate for domains ${A},${B}`,
  `Router web-${T}@file uses ${A}`,
  `acme: Registering account for admin@${B}`,
  `acme: Trying to solve DNS-01 for app.${A}`,
].map((message) => ({ type: 'stdout', message }));
const getContainerLogs = jest.fn(async (instanceId: string) => (instanceId === id.master ? masterLines() : [{ type: 'stdout', message: `own log of ${instanceId}` }]));
jest.unstable_mockModule('../../src/services/traefik/logsService.js', () => ({
  getContainerLogs,
  streamContainerLogs: async (_id: string, _d: unknown, _e: unknown, onEnd: () => void) => { setTimeout(onEnd, 5); return () => {}; },
}));
jest.unstable_mockModule('../../src/services/traefik/containerStats.js', () => ({ normalizeDockerStats: () => ({}), collectContainerStats: async (name: string) => ({ found: true, available: true, container: name }) }));
jest.unstable_mockModule('../../src/services/traefik/traefikMetrics.js', () => ({
  TRAEFIK_METRICS_PORT: 8082, parsePrometheusText: () => [], summarizeFlow: () => ({ requests: 1 }), estimateQuantileMs: () => null,
  execCapture: async () => '', readTraefikMetrics: async () => ({ text: '# metrics' }),
}));
jest.unstable_mockModule('../../src/services/wafService.js', () => ({ default: {
  getStatus: async (dId: string) => ({ enabled: true, status: 'RUNNING', of: dId }), getLogs: async (dId: string) => ({ logs: `waf of ${dId}` }),
  getExclusions: async () => ({ enabled: true, exclusions: [] }),
} }));

const OBS = (i: string) => [`/api/traefik/instances/${i}/logs`, `/api/traefik/instances/${i}/stats`, `/api/traefik/instances/${i}/metrics?service=web`,
  `/api/traefik/instances/${i}/waf/status`, `/api/traefik/instances/${i}/waf/logs`, `/api/traefik/instances/${i}/waf/exclusions`,
  `/api/traefik/instances/${i}/entrypoints`, `/api/traefik/instances/${i}/logs/stream`, `/api/traefik/instances/${i}/edge-metrics?hop=dispatcher`,
  `/api/traefik/instances/${i}/version`];

describeRealDb('delegation BOLA matrix — observation (real database)', dbUrl, () => {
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
      prisma.traefikInstance.create({ data: { name: `${T}-${k}`, containerName: `${T}-${k}`, role, parentId, metricsPort: 8082 } });
    id.master = (await inst('master', 'MASTER')).id;
    id.iA = (await inst('ia', 'DISPATCHER', id.master)).id;
    id.iB = (await inst('ib', 'DISPATCHER', id.master)).id;
    for (const [k, role] of [['A', 'CLIENT'], ['B', 'CLIENT'], ['C', 'CLIENT'], ['ADMIN', 'ADMIN']] as const) {
      id[`user${k}`] = (await prisma.user.create({ data: { email: `${T}-${k.toLowerCase()}@x.test`, role, status: 'ACTIVE' } })).id;
    }
    await prisma.userInstanceGrant.createMany({ data: [{ userId: id.userA, traefikId: id.iA }, { userId: id.userB, traefikId: id.iB }, { userId: id.userC, traefikId: id.master }] });
    id.dA = (await prisma.domain.create({ data: { name: A, traefikId: id.iA } })).id;
    id.dB = (await prisma.domain.create({ data: { name: B, traefikId: id.iB } })).id;
    id.dShop = (await prisma.domain.create({ data: { name: SHOP, traefikId: id.iB } })).id;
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
    app.use('/api/delegation', devModeAuth, delegationModule.router);
  }, 30_000); // seeding a real database under a full parallel run can exceed the 5 s default

  afterAll(async () => {
    if (!prisma) return;
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, parentId: { not: null } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
    delete process.env.DELEGATION_ENABLED;
  });

  const as = (who: 'A' | 'B' | 'C' | 'ADMIN', path: string) => request(app).get(path).set('x-test-user', id[`user${who}`]);

  it('a client observes ITS container: logs, stream, stats, metrics, WAF status/logs/exclusions, entry points', async () => {
    for (const p of OBS(id.iA)) {
      const r = await as('A', p);
      expect([p, r.status]).toEqual([p, 200]);
    }
    expect((await as('A', `/api/traefik/instances/${id.iA}/logs`)).body).toEqual([{ type: 'stdout', message: `own log of ${id.iA}` }]);
    expect((await as('A', `/api/traefik/instances/${id.iA}/waf/logs`)).body).toEqual({ logs: `waf of ${id.iA}` });
  });

  it('another client\'s container, the Master, a missing id → the SAME 404, on every observation endpoint', async () => {
    for (const other of [id.iB, id.master, RANDOM_ID]) {
      for (const p of OBS(other)) {
        const r = await as('A', p);
        expect([p, r.status, r.body]).toEqual([p, 404, { error: 'Instance not found' }]);
      }
    }
  });

  it('no aggregation: even a client GRANTED the Master cannot observe it (logs/stats/metrics/WAF)', async () => {
    for (const p of OBS(id.master)) {
      const r = await as('C', p);
      expect([p, r.status]).toEqual([p, 404]);
    }
  });

  it('D5 double protection: the grants API REFUSES a Master (source); a Master granted anyway stays unusable (usage, above)', async () => {
    const put = (ids: string[]) => request(app).put(`/api/delegation/users/${id.userA}/grants`).set('x-test-user', id.userADMIN).send({ traefikIds: ids });
    const r = await put([id.iA, id.master]);
    expect([r.status, r.body.code, r.body.masters]).toEqual([400, 'CANNOT_GRANT_MASTER', [id.master]]);
    expect((await prisma.userInstanceGrant.findMany({ where: { userId: id.userA } })).map((g) => g.traefikId)).toEqual([id.iA]);
    expect((await put([id.iA])).status).toBe(200); // a dispatcher is fine
  });

  it('ACME leak fixed: from the Master\'s log, A gets ONLY lines about its own domain (no B, no mixed line, no keyword-less line)', async () => {
    getContainerLogs.mockClear();
    const r = await as('A', `/api/certificates/domain/${id.dA}/acme-logs`).expect(200);
    expect(getContainerLogs).toHaveBeenCalledWith(id.master, { tail: 500 }); // the issuing instance
    expect(r.body.lines.map((l: { message: string }) => l.message)).toEqual([
      `legolib: [INFO] [${A}] acme: Obtaining bundled SAN certificate`,
      `acme: Trying to solve DNS-01 for app.${A}`,
    ]);
    expect(JSON.stringify(r.body)).not.toContain(B);
    expect(JSON.stringify(r.body)).not.toContain(SHOP); // B's sub-domain of A's domain
  });

  it('…and B gets only its own lines, its sub-domain of A\'s domain included; no line about A', async () => {
    const beta = (await as('B', `/api/certificates/domain/${id.dB}/acme-logs`).expect(200)).body.lines.map((l: { message: string }) => l.message);
    expect(beta).toEqual([`legolib: [INFO] [${B}] acme: Obtaining bundled SAN certificate`, `acme: Registering account for admin@${B}`]);
    const shop = (await as('B', `/api/certificates/domain/${id.dShop}/acme-logs`).expect(200)).body.lines.map((l: { message: string }) => l.message);
    expect(shop).toEqual([`acme: error for *.${SHOP}: rateLimited`]);
  });

  it('ACME logs of another client\'s domain → the same 404 as a missing domain', async () => {
    const theirs = await as('A', `/api/certificates/domain/${id.dB}/acme-logs`);
    const missing = await as('A', `/api/certificates/domain/${RANDOM_ID}/acme-logs`);
    expect([theirs.status, theirs.body]).toEqual([404, missing.body]);
  });

  it('endpoints still closed to clients stay 403 (preflight, config preview, docker routes)', async () => {
    for (const p of [`/api/traefik/instances/${id.iA}/preflight`, `/api/traefik/instances/${id.iA}/config-preview`, `/api/traefik/instances/${id.iA}/docker-routes`]) {
      const r = await as('A', p);
      expect([p, r.status, r.body.code]).toEqual([p, 403, 'CLIENT_FORBIDDEN']);
    }
  });

  it('ADMIN unchanged: observes the Master; its ACME panel keeps the former behaviour (domain\'s own instance)', async () => {
    expect((await as('ADMIN', `/api/traefik/instances/${id.master}/logs`)).status).toBe(200);
    getContainerLogs.mockClear();
    await as('ADMIN', `/api/certificates/domain/${id.dA}/acme-logs`).expect(200);
    expect(getContainerLogs).toHaveBeenCalledWith(id.iA, { tail: 500 });
  });
});
