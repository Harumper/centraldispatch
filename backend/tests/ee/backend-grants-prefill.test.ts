// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2 — ZERO REGRESSION of the migration's prefill, real database: for every account, the FULL grants the migration's
 * own INSERT (read from migration.sql, run in a rolled-back transaction) creates are EXACTLY the backends it sees today
 * through utils/scope.ts (scopeWhere.backend with ownerId). Shared backends get nothing; a CLIENT, an unscoped operator
 * and an admin get nothing. Run with DELEGATION_DB_URL=postgresql://… (throwaway DB, schema pushed).
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import type { Seed } from './helpers/scopedSeed.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const MIGRATION = new URL('../../src/prisma/migrations/20261110000000_backend_access_grants/migration.sql', import.meta.url).pathname;
const stub = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : jest.fn(async () => ({}))) });
jest.unstable_mockModule('../../src/services/traefikService.js', () => ({ default: stub() }));
jest.unstable_mockModule('../../src/services/dnsService.js', () => ({ default: stub(), resolveLocalDnsTargetIp: async () => '127.0.0.1' }));

/** The prefill statement exactly as the migration runs it (from `WITH scopable` to the end). */
const prefillSql = () => { const sql = readFileSync(MIGRATION, 'utf8'); return sql.slice(sql.indexOf('WITH scopable')); };

describeRealDb('P1 v2 — the grants prefill reproduces today\'s visibility exactly (real database)', dbUrl, () => {
  let s: Seed;
  beforeAll(async () => {
    s = await (await import('./helpers/scopedSeed.js')).seedScoped(dbUrl!, 'bgp');
    const { prisma, T, id } = s;
    // the ownership branches of today's rule, beyond the seed: an own unused backend, an own route-less service and its backend,
    // a DNS-named backend in the perimeter, another operator's unused backend
    id.bOwnUnused = (await prisma.backend.create({ data: { name: `${T}-bOwnUnused`, host: `${T}-own-unused.lan`, createdById: id.opA } })).id;
    id.sOwnLoose = (await prisma.service.create({ data: { name: `${T}-sOwnLoose`, createdById: id.opA } })).id;
    id.bOnLoose = (await prisma.backend.create({ data: { name: `${T}-bOnLoose`, host: `${T}-on-loose.lan` } })).id;
    await prisma.serviceBackend.create({ data: { serviceId: id.sOwnLoose, backendId: id.bOnLoose, port: 8080 } });
    id.bOtherUnused = (await prisma.backend.create({ data: { name: `${T}-bOtherUnused`, host: `${T}-other-unused.lan`, createdById: id.opB } })).id;
  }, 30_000);
  afterAll(async () => { if (s) await (await import('./helpers/scopedSeed.js')).cleanupScoped(s); });

  it('every account: prefilled FULL grants = the backends visible today; shared ones and non-scopable accounts get nothing', async () => {
    const { prisma, T, id } = s;
    const { scopeWhere, withScope } = await import('../../src/utils/scope.js');
    const accounts = ['opA', 'vwA', 'kcA', 'opB', 'clA', 'opG', 'admin'];
    const today: Record<string, string[]> = {};
    for (const who of accounts) {
      const grants = await prisma.userInstanceGrant.findMany({ where: { userId: id[who] }, select: { traefikId: true } });
      const scopable = !['clA', 'admin'].includes(who) && grants.length > 0;
      const rows = scopable
        ? await prisma.backend.findMany({ where: withScope({ name: { startsWith: T } }, scopeWhere.backend({ instanceIds: grants.map((g) => g.traefikId), ownerId: id[who] })), select: { name: true } })
        : [];
      today[who] = rows.map((r) => r.name.replace(`${T}-`, '')).sort();
    }
    const prefilled: Record<string, string[]> = {};
    const modes = new Set<string>();
    await prisma.$transaction(async (tx) => {
      // the migration runs on the table it has just created: empty — the seed's own grants are dropped (rolled back below)
      await tx.$executeRawUnsafe('DELETE FROM "backend_access_grants"');
      await tx.$executeRawUnsafe(prefillSql());
      for (const who of accounts) {
        const rows = await tx.backendAccessGrant.findMany({ where: { userId: id[who], backend: { name: { startsWith: T } } }, select: { mode: true, backend: { select: { name: true } } } });
        rows.forEach((r) => modes.add(r.mode));
        prefilled[who] = rows.map((r) => r.backend.name.replace(`${T}-`, '')).sort();
      }
      throw new Error('ROLLBACK'); // the migration's effect is read, never left behind in the shared test database
    }).catch((e: Error) => { if (e.message !== 'ROLLBACK') throw e; });
    expect(prefilled).toEqual(today);
    expect(today.opA).toEqual(['bA', 'bCasc', 'bOnLoose', 'bOwnUnused']); // exclusive + own unused + on an own route-less service
    expect(today.opB).toEqual(['bOtherUnused']); // bB? none: sB's backends are shared (bShared, bCascShared)
    expect([today.clA, today.opG, today.admin]).toEqual([[], [], []]);
    expect([...modes]).toEqual(['FULL']);
    for (const who of accounts) for (const shared of ['bShared', 'bCascShared']) expect(prefilled[who]).not.toContain(shared);
  });
});
