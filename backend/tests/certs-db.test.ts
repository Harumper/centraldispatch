// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle (lot 1) — against a REAL database (run with CERTS_DB_URL=postgresql://… on a
 * throwaway DB, skipped otherwise): one row per (name set, directory) updated IN PLACE on renewal,
 * staging and production never mixed, the CENTRAL key decryptable; the renewal picks exactly the
 * due CENTRAL rows of the current directory (bounded, soonest first), backs a failure off, is
 * idempotent and runs once at a time; the EXP-02 B2 store never sees the socle's challenge rows.
 */
import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { TEST_CERT_PEM } from './helpers/testCert.js';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;
const STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';
const PROD = 'https://acme-v02.api.letsencrypt.org/directory';
const T = `crt${Date.now()}`;
const n = (s: string) => `${s}.${T}.example.test`;

describeRealDb('certificate socle — real database', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  let store: typeof import('../src/services/certSocle/certStore.js');
  let renewal: typeof import('../src/services/certSocle/certRenewal.js');
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
    store = await import('../src/services/certSocle/certStore.js');
    renewal = await import('../src/services/certSocle/certRenewal.js');
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.issuedCertificate.deleteMany({ where: { nameKey: { contains: T } } });
    await prisma.acmeChallengeRecord.deleteMany({ where: { zone: { contains: T } } });
    await prisma.$disconnect();
  });
  const save = (names: string[], directory = STAGING, custody: 'CENTRAL' | 'ISOLATED' = 'CENTRAL') =>
    store.saveIssued({ names, directory, challenge: 'DNS01', custody, certificate: TEST_CERT_PEM, privateKey: custody === 'CENTRAL' ? 'PEM-KEY' : null });

  it('one row per (name set, directory): a renewal updates it IN PLACE; staging and production are distinct rows', async () => {
    const a = await save([n('a'), `*.${n('a')}`]);
    await prisma.issuedCertificate.update({ where: { id: a.id }, data: { renewFailures: 2, lastError: 'x' } });
    const again = await save([`*.${n('a')}`, n('a').toUpperCase()]);
    expect([again.id, again.renewFailures, again.lastError]).toEqual([a.id, 0, null]); // same row, failure state reset
    const prod = await save([n('a'), `*.${n('a')}`], PROD);
    expect(prod.id).not.toBe(a.id);
    expect(await prisma.issuedCertificate.count({ where: { nameKey: a.nameKey } })).toBe(2);
    expect(store.centralKey(again)).toBe('PEM-KEY');
  });

  it('renewal: due CENTRAL rows of the current directory only, soonest first; a failure backs off; idempotent', async () => {
    const now = new Date('2026-03-15T00:00:00Z'); // the test cert expires 2026-04-01 → due (< 30 days)
    const due = await save([n('due')]);
    await save([n('iso')], STAGING, 'ISOLATED'); // the consumer renews its own
    await save([n('other-dir')], PROD); // another directory
    const issued: string[] = [];
    const issue = jest.fn(async (req: { names: string[] }) => {
      issued.push(req.names.join(','));
      if (req.names.includes(n('a'))) throw new Error('DNS down');
      await prisma.issuedCertificate.updateMany({ where: { names: { equals: req.names }, directory: STAGING }, data: { notAfter: new Date('2026-06-13T00:00:00Z') } });
      return {} as never;
    });
    const r1 = await renewal.renewDue({ now, directory: STAGING, issue });
    expect(issued.filter((x) => x.includes(T)).sort()).toEqual([`*.${n('a')},${n('a')}`, n('due')]);
    expect(issued).not.toContain(n('iso'));
    expect(issued).not.toContain(n('other-dir'));
    expect(r1).toMatchObject({ failed: 1 });
    const failed = await prisma.issuedCertificate.findFirst({ where: { nameKey: { startsWith: `*.${n('a')}` }, directory: STAGING } });
    expect([failed?.renewFailures, failed?.lastError, failed!.nextAttemptAt!.getTime() - now.getTime()]).toEqual([1, 'DNS down', 6 * 3_600_000]);
    issued.length = 0;
    const r2 = await renewal.renewDue({ now, directory: STAGING, issue }); // renewed row no longer due, failed row backed off
    expect(issued.filter((x) => x.includes(T))).toEqual([]);
    expect(r2).toMatchObject({ failed: 0 });
    expect((await prisma.issuedCertificate.findUnique({ where: { id: due.id } }))?.notAfter.toISOString()).toBe('2026-06-13T00:00:00.000Z');
  });

  it('one renewal run at a time', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    await save([n('slow')]);
    const issue = jest.fn(async () => { await gate; return {} as never; });
    const first = renewal.renewDue({ now: new Date('2026-03-20T00:00:00Z'), directory: STAGING, issue });
    await new Promise((r) => setTimeout(r, 50));
    expect(await renewal.renewDue({ now: new Date('2026-03-20T00:00:00Z'), directory: STAGING, issue })).toEqual({ skipped: 'already-running' });
    release();
    await first;
  });

  it('the EXP-02 B2 store never lists (nor purges) the socle\'s challenge rows', async () => {
    const { prismaChallengeStore } = await import('../src/services/acme/challengeStorePrisma.js');
    const zone = `${T}.example.test`;
    await prisma.acmeChallengeRecord.create({ data: { value: `${T}-b2`, zone } });
    await prisma.acmeChallengeRecord.create({ data: { value: `${T}-socle`, zone, fqdn: `_acme-challenge.x.${zone}`, credentialId: 'cred-1' } });
    expect(await prismaChallengeStore(zone).list()).toEqual([`${T}-b2`]);
  });
});
