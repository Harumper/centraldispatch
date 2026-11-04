// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Retrait de l'agent, lot 6 — migration 20261115000000_drop_agent_tables against a REAL database (CERTS_DB_URL,
 * throwaway; skipped otherwise): the four agent / standby tables and their two enums are gone; what the lot keeps is
 * still there — "CertConsumer" with its agent columns (read by the certificate socle), "ServiceBackend"."verifyByAgent";
 * the migration replays without error (IF EXISTS). Lot C of the Backend termination's removal: "Route"."tlsPassthrough"
 * is gone too (migration 20261116000000, replayed here as well).
 */
import { it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'fs';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;
const SQL = readFileSync(new URL('../src/prisma/migrations/20261115000000_drop_agent_tables/migration.sql', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(';').map((s) => s.trim()).filter(Boolean);
const DROPPED = ['agent_deployments', 'agent_registrations', 'ha_standby_hosts', 'agent_pki'];
const SQL_C = readFileSync(new URL('../src/prisma/migrations/20261116000000_drop_route_tls_passthrough/migration.sql', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(';').map((s) => s.trim()).filter(Boolean);

describeRealDb('migration — the agent tables dropped, the kept columns intact (real database)', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  const tables = async () => (await prisma.$queryRawUnsafe<Array<{ t: string }>>(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ANY($1)`, DROPPED)).map((r) => r.t);
  const types = async () => (await prisma.$queryRawUnsafe<Array<{ t: string }>>(`SELECT typname AS t FROM pg_type WHERE typname IN ('AgentRegistrationStatus', 'AgentReloadKind')`)).map((r) => r.t);
  const columns = async (table: string) => (await prisma.$queryRawUnsafe<Array<{ c: string }>>(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, table)).map((r) => r.c);
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
  });
  afterAll(async () => { await prisma?.$disconnect(); });

  it('the four tables and the two enums are absent; replayed, the migration changes nothing and does not fail', async () => {
    expect(await tables()).toEqual([]);
    expect(await types()).toEqual([]);
    for (const s of SQL) await prisma.$executeRawUnsafe(s); // IF EXISTS: replayable
    expect(await tables()).toEqual([]);
  });

  it('lot C: Route.tlsPassthrough is gone; replayed, the migration does not fail; the Route columns around it intact', async () => {
    expect(await columns('Route')).not.toContain('tlsPassthrough');
    for (const s of SQL_C) await prisma.$executeRawUnsafe(s); // IF EXISTS: replayable
    expect(await columns('Route')).not.toContain('tlsPassthrough');
    expect(await columns('Route')).toEqual(expect.arrayContaining(['tlsEnabled', 'brandAllErrors', 'serviceUrl']));
  });

  it('kept: CertConsumer and its agent columns, ServiceBackend.verifyByAgent', async () => {
    expect(await columns('CertConsumer')).toEqual(expect.arrayContaining(['backendId', 'agentFingerprint', 'agentPrevFingerprint', 'agentVersion', 'agentHost', 'agentTargetVersion']));
    expect(await columns('ServiceBackend')).toContain('verifyByAgent');
  });
});
