// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Migration 20261111000000_agents_central_only, REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise): the
 * agents (a consumer WITH a backend) and their deployments still marked ISOLATED become CENTRAL; every other machine
 * identity (here a DNS-01 client) keeps its custody; applied twice, nothing more changes.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'fs';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `acm${Date.now()}`;
const SQL = readFileSync(new URL('../../src/prisma/migrations/20261111000000_agents_central_only/migration.sql', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(';').map((s) => s.trim()).filter(Boolean);

describeRealDb('migration — agents CENTRAL only (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  const id: Record<string, string> = {};
  beforeAll(async () => {
    prisma = (await import('../../src/config/database.js')).default;
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } });
    id.agent = (await prisma.certConsumer.create({ data: { name: `${T}-agent`, tokenHash: 'x', custody: 'ISOLATED', backendId: backend.id } })).id;
    id.client = (await prisma.certConsumer.create({ data: { name: `${T}-client`, tokenHash: 'x', custody: 'ISOLATED' } })).id;
    const domain = await prisma.domain.create({ data: { name: `${T}.example.net` } }); // lot T3.3b: a deployment always has its domain
    id.dep = (await prisma.agentDeployment.create({ data: { consumerId: id.agent, domainId: domain.id, names: [`app.${T}.example.net`], custody: 'ISOLATED', certPath: '/c', keyPath: '/k' } })).id;
  }, 30_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  const state = async () => ({
    agent: (await prisma.certConsumer.findUniqueOrThrow({ where: { id: id.agent } })).custody,
    client: (await prisma.certConsumer.findUniqueOrThrow({ where: { id: id.client } })).custody,
    dep: (await prisma.agentDeployment.findUniqueOrThrow({ where: { id: id.dep } })).custody,
  });

  it('the agent and its deployment become CENTRAL; a DNS-01 client keeps ISOLATED; idempotent', async () => {
    expect(await state()).toEqual({ agent: 'ISOLATED', client: 'ISOLATED', dep: 'ISOLATED' });
    for (const s of SQL) await prisma.$executeRawUnsafe(s);
    expect(await state()).toEqual({ agent: 'CENTRAL', client: 'ISOLATED', dep: 'CENTRAL' });
    for (const s of SQL) await prisma.$executeRawUnsafe(s);
    expect(await state()).toEqual({ agent: 'CENTRAL', client: 'ISOLATED', dep: 'CENTRAL' });
  });
});
