// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Seed + app for the SCOPED staff BOLA matrices (real database, DELEGATION_DB_URL). Two dispatchers
 * under a Master; opA / vwA / clA scoped to iA, opB to iB, opG an unscoped operator, admin.
 * Exclusive vs shared resources:  sA (dA only), sB (dB only), sShared (dA + dB), sCasc (dA2 only),
 * sCascShared (dA2 + dB); backends bA (sA), bShared (sA + sB), bCasc (sCasc), bCascShared (sCasc + sB).
 * P1 v2: backend grants as the migration prefills them (FULL on today's exclusive ones), opA may create backend hosts.
 * The side-effecting services (config apply, DNS) are mocked by the caller BEFORE calling this.
 */
import express from 'express';
import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';

/** `ip(n)`: an IPv4 of the documentation range (198.51.100.0/24), distinct per run — a delegated account writes IPv4 literals only. */
export interface Seed { T: string; id: Record<string, string>; app: express.Express; prisma: typeof import('../../../src/config/database.js').default; ip: (n: number) => string }
const TEST_NET = '198.51.100.';

export async function seedScoped(dbUrl: string, tag: string): Promise<Seed> {
  process.env.DATABASE_URL = dbUrl;
  process.env.DELEGATION_ENABLED = 'true';
  const T = `${tag}${Date.now()}`;
  const ip = (n: number) => `${TEST_NET}${((Number(T.slice(-3)) + n) % 250) + 1}`;
  const id: Record<string, string> = {};
  const prisma = (await import('../../../src/config/database.js')).default;
  const { clientGate } = await import('../../../src/middleware/clientGate.js');
  const { devModeAuth } = await import('../../../src/middleware/auth.js');
  const { PROTECTED_MOUNTS } = await import('../../../src/routeTable.js');
  const delegationModule = await import('../../../src/ee/delegation/delegationModule.js');
  (await import('../../../src/eeRegistry.js')).registerDelegationHooks(delegationModule.delegation);

  const inst = (k: string, role: 'MASTER' | 'DISPATCHER', parentId?: string) =>
    prisma.traefikInstance.create({ data: { name: `${T}-${k}`, containerName: `${T}-${k}`, role, parentId } });
  id.master = (await inst('master', 'MASTER')).id;
  id.iA = (await inst('ia', 'DISPATCHER', id.master)).id;
  id.iB = (await inst('ib', 'DISPATCHER', id.master)).id;
  const users = [['opA', 'OPERATOR'], ['vwA', 'VIEWER'], ['clA', 'CLIENT'], ['opB', 'OPERATOR'], ['opG', 'OPERATOR'], ['kcA', 'OPERATOR'], ['admin', 'ADMIN']] as const;
  for (const [k, role] of users) {
    id[k] = (await prisma.user.create({ data: { email: `${T}-${k.toLowerCase()}@x.test`, role, status: 'ACTIVE', useKeycloakRole: k === 'kcA' } })).id;
  }
  await prisma.userInstanceGrant.createMany({ data: ['opA', 'vwA', 'clA', 'kcA'].map((k) => ({ userId: id[k], traefikId: id.iA })).concat([{ userId: id.opB, traefikId: id.iB }]) });
  for (const [k, inst2] of [['dA', 'iA'], ['dA2', 'iA'], ['dB', 'iB']]) id[k] = (await prisma.domain.create({ data: { name: `${T}-${k.toLowerCase()}.test`, traefikId: id[inst2] } })).id;
  for (const k of ['sA', 'sB', 'sShared', 'sCasc', 'sCascShared']) id[k] = (await prisma.service.create({ data: { name: `${T}-${k}` } })).id;
  const route = async (k: string, domain: string, service: string) => {
    id[k] = (await prisma.route.create({ data: { name: `${T}-${k}`, domainId: id[domain], serviceId: id[service], serviceUrl: 'http://x:1', subdomain: k.toLowerCase() } })).id;
  };
  await route('rA', 'dA', 'sA'); await route('rB', 'dB', 'sB'); await route('rSA', 'dA', 'sShared'); await route('rSB', 'dB', 'sShared');
  await route('rC', 'dA2', 'sCasc'); await route('rCSA', 'dA2', 'sCascShared'); await route('rCSB', 'dB', 'sCascShared');
  const backend = async (k: string, services: string[]) => {
    // bShared: an IPv4 — a delegated account must be able to name it to be refused BY THE DEDUP (409), not by the IP rule
    id[k] = (await prisma.backend.create({ data: { name: `${T}-${k}`, host: k === 'bShared' ? ip(1) : `${T}-${k.toLowerCase()}.lan` } })).id;
    for (const s of services) await prisma.serviceBackend.create({ data: { serviceId: id[s], backendId: id[k], port: 80 } });
  };
  await backend('bA', ['sA']); await backend('bShared', ['sA', 'sB']); await backend('bCasc', ['sCasc']); await backend('bCascShared', ['sCasc', 'sB']);
  // P1 v2: the database an upgraded install has — the migration's own prefill (FULL on what each scoped account saw), and
  // opA allowed to create backend hosts (the creation paths below); opB keeps the default (admin-only creation)
  const migration = readFileSync(new URL('../../../src/prisma/migrations/20261110000000_backend_access_grants/migration.sql', import.meta.url), 'utf8');
  await prisma.$executeRawUnsafe(`${migration.slice(migration.indexOf('WITH scopable')).replace(/;\s*$/, '')} ON CONFLICT DO NOTHING`);
  await prisma.user.update({ where: { id: id.opA }, data: { canCreateBackends: true } });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const who = req.header('x-test-user');
    const kc = req.header('x-test-kc'); // a Keycloak session (roles from the IdP) instead of a local one
    if (who) (req as unknown as { session: object }).session = { user: { id: who, dbUserId: who, email: `${who}@x.test`, ...(kc ? { roles: kc.split(',') } : { localAuth: true }) } };
    next();
  });
  app.use(clientGate); // the CORE gate: hands CLIENT and scoped sessions to the module's gate
  for (const m of PROTECTED_MOUNTS) app.use(m.prefix, devModeAuth, m.router);
  app.use('/api/delegation', devModeAuth, delegationModule.router); // the module's own admin routes, mounted as index.ts does
  // the delegated host rule reads the Docker networks (the CD host's own addresses): no socket in the CI test job
  const { docker } = await import('../../../src/services/traefik/dockerClient.js');
  jest.spyOn(docker, 'listNetworks').mockResolvedValue([] as never);
  return { T, id, app, prisma, ip };
}

export async function cleanupScoped({ T, prisma }: Seed): Promise<void> {
  await prisma.route.deleteMany({ where: { name: { startsWith: T } } });
  await prisma.serviceBackend.deleteMany({ where: { service: { name: { startsWith: T } } } });
  await prisma.service.deleteMany({ where: { name: { startsWith: T } } });
  await prisma.backend.deleteMany({ where: { OR: [{ name: { startsWith: T } }, { host: { startsWith: T } }, { name: { startsWith: `auto-${T}` } }, { host: { startsWith: TEST_NET } }] } });
  await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: T } } });
  await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, parentId: { not: null } } });
  await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
  await prisma.$disconnect();
  delete process.env.DELEGATION_ENABLED;
}
