// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D3 — migration 20261117000000_drop_domain_acme_credential against a REAL database (CERTS_DB_URL, throwaway;
 * skipped otherwise): "Domain"."acmeCredentialId" is gone; replayed, the migration does not fail; its guard REFUSES to
 * run while a domain still carries its own credential (it would silently move to the hub) and lets it through once
 * cleared; the hub credential ("AppSettings"."ovhCredentialId") is untouched.
 */
import { it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'fs';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;
// Top-level statements only: the DO block's own statements are indented, never split there.
const SQL = readFileSync(new URL('../src/prisma/migrations/20261117000000_drop_domain_acme_credential/migration.sql', import.meta.url), 'utf8')
  .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
  .split(/;\s*\n(?=(?:ALTER|DROP|DO)\b|\s*$)/).map((s) => s.trim().replace(/;$/, '')).filter(Boolean);
const T = `d3m${Date.now()}`;

describeRealDb('migration — Domain.acmeCredentialId dropped, guarded (real database)', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  const columns = async (table: string) => (await prisma.$queryRawUnsafe<Array<{ c: string }>>(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, table)).map((r) => r.c);
  const run = async () => { for (const s of SQL) await prisma.$executeRawUnsafe(s); };
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
  });
  afterAll(async () => {
    await prisma?.$executeRawUnsafe('ALTER TABLE "Domain" DROP COLUMN IF EXISTS "acmeCredentialId"').catch(() => {});
    await prisma?.domain.deleteMany({ where: { name: { startsWith: T } } }).catch(() => {});
    await prisma?.$disconnect();
  });

  it('four top-level statements (guard, FK, index, column); the column is gone; replayed, the migration does not fail; the hub credential column stays', async () => {
    expect(SQL).toHaveLength(4);
    expect(await columns('Domain')).not.toContain('acmeCredentialId');
    await run();
    expect(await columns('Domain')).not.toContain('acmeCredentialId');
    expect(await columns('AppSettings')).toContain('ovhCredentialId'); // the hub's (Prisma: acmeCredentialId)
  });

  it('the guard refuses while a domain still carries its own credential, and passes once it is cleared', async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE "Domain" ADD COLUMN "acmeCredentialId" TEXT');
    const d = await prisma.domain.create({ data: { name: `${T}.example.test` }, select: { id: true } });
    await prisma.$executeRawUnsafe('UPDATE "Domain" SET "acmeCredentialId" = $1 WHERE id = $2', 'some-credential', d.id);
    await expect(run()).rejects.toThrow(/still set on a domain/);
    expect(await columns('Domain')).toContain('acmeCredentialId'); // nothing dropped
    await prisma.$executeRawUnsafe('UPDATE "Domain" SET "acmeCredentialId" = NULL WHERE id = $1', d.id);
    await run();
    expect(await columns('Domain')).not.toContain('acmeCredentialId');
  });
});
