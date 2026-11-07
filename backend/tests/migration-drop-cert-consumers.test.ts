// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Migration 20261118000000_drop_cert_consumers against a REAL database (CERTS_DB_URL, throwaway; skipped otherwise).
 * The two tables are first rebuilt as the Pro migrations left them (their own CREATE / INDEX / ALTER statements of
 * 20261022, 20261023 and 20261024 — the internal foreign key and the outgoing ones to Domain, TraefikInstance and
 * Backend), so the drop is proven without CASCADE: then both are absent, the migration replays without error
 * (IF EXISTS), and what stays is intact — the free "consumerId" columns, "IssuedCertificate"."owner" and its unique
 * key, the "CertCustody" enum.
 */
import { it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'fs';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;
const sqlOf = (name: string) => readFileSync(new URL(`../src/prisma/migrations/${name}/migration.sql`, import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').split(';').map((s) => s.trim()).filter(Boolean);
const SQL = sqlOf('20261118000000_drop_cert_consumers');
const TABLES = ['CertConsumer', 'CertConsumerDomain'];
/** The statements that built the two tables (and only them) — the agent tables' own statements are left out. */
const REBUILD = ['20261022000000_cert_broker_consumers', '20261023000001_cert_broker_dispatcher_identity', '20261024000000_agent_backend_certs']
  .flatMap(sqlOf).filter((s) => /^(CREATE TABLE|ALTER TABLE|CREATE (UNIQUE )?INDEX "[^"]+" ON) "CertConsumer(Domain)?"/.test(s));

describeRealDb('migration — the broker consumers\' tables dropped, the free consumerId columns intact (real database)', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  const tables = async () => (await prisma.$queryRawUnsafe<Array<{ t: string }>>(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ANY($1)`, TABLES)).map((r) => r.t).sort();
  const columns = async (table: string) => (await prisma.$queryRawUnsafe<Array<{ c: string }>>(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, table)).map((r) => r.c);
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
  });
  afterAll(async () => {
    for (const s of SQL) await prisma?.$executeRawUnsafe(s); // never leave the rebuilt tables behind
    await prisma?.$disconnect();
  });

  it('rebuilt as the Pro migrations left them, both tables go without CASCADE; replayed, the migration does not fail', async () => {
    for (const s of SQL) await prisma.$executeRawUnsafe(s); // a clean start, whatever the database held
    expect(REBUILD.length).toBeGreaterThanOrEqual(8); // 2 tables, their keys, the columns of 23/24 — not an empty filter
    for (const s of REBUILD) await prisma.$executeRawUnsafe(s);
    expect(await tables()).toEqual(TABLES);
    for (const s of SQL) await prisma.$executeRawUnsafe(s);
    expect(await tables()).toEqual([]);
    for (const s of SQL) await prisma.$executeRawUnsafe(s); // IF EXISTS: replayable
    expect(await tables()).toEqual([]);
  });

  it('kept: the free consumerId columns, IssuedCertificate.owner and its unique key, the CertCustody enum', async () => {
    expect(await columns('IssuedCertificate')).toEqual(expect.arrayContaining(['consumerId', 'owner', 'custody']));
    expect(await columns('CertIssuanceLog')).toContain('consumerId');
    expect(await columns('AcmeChallengeRecord')).toContain('consumerId');
    const idx = await prisma.$queryRawUnsafe<Array<{ i: string }>>(`SELECT indexname AS i FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'IssuedCertificate'`);
    expect(idx.map((r) => r.i)).toEqual(expect.arrayContaining(['IssuedCertificate_nameKey_directory_owner_key', 'IssuedCertificate_consumerId_idx']));
    const labels = await prisma.$queryRawUnsafe<Array<{ l: string }>>(`SELECT e.enumlabel AS l FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'CertCustody' ORDER BY e.enumsortorder`);
    expect(labels.map((r) => r.l)).toEqual(['ISOLATED', 'CENTRAL']);
  });
});
