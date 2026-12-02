// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C1 — the blocking fixes of the certificate socle, on fakes:
 *  - an orphan challenge row whose credential is gone / inactive is forgotten (never fatal), a
 *    transient provider error keeps it; cleanup scopes: the run's own values, or crash orphans only;
 *  - a failing orphan cleanup never fails an issuance;
 *  - issuance is serialized and idempotent (a set stored while waiting is reused, not re-issued);
 *  - every renewal outcome is notified, `renewalHealth` lists what is failing;
 *  - files mode with the issuer off → alert; staging where production is expected → refused.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

type Row = Record<string, any>;
const db = {
  records: [] as Row[], creds: new Map<string, Row>(), certs: [] as Row[], updates: [] as Row[],
  settings: { masterTlsSource: 'TRAEFIK_ACME', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory' } as Row,
  lastWhere: null as Row | null,
};
const deleted: string[] = [];
const notified: string[][] = [];
let providerFails = false;
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: { findUnique: async () => db.settings },
  dnsCredential: { findUnique: async ({ where }: Row) => db.creds.get(where.id) ?? null },
  acmeChallengeRecord: {
    findMany: async ({ where }: Row) => { db.lastWhere = where; return db.records.filter((r) => (!where.value || where.value.in.includes(r.value)) && (!where.createdAt || r.createdAt < where.createdAt.lt)); },
    delete: async ({ where }: Row) => { db.records = db.records.filter((r) => r.id !== where.id); },
  },
  issuedCertificate: {
    findMany: async () => db.certs,
    count: async ({ where }: Row) => db.certs.filter((c) => c.directory === where.directory).length,
    update: async (a: Row) => { db.updates.push(a); return a; },
  },
} }));
jest.unstable_mockModule('../src/services/certSocle/dnsTxt.js', () => ({
  zonesOfCredential: async () => [],
  txtOpsFor: () => ({ create: async () => {}, deleteByValue: async (_z: string, _f: string, v: string) => { if (providerFails) throw new Error('OVH 503'); deleted.push(v); } }),
}));
jest.unstable_mockModule('../src/services/notification/eventNotifiers.js', () => ({
  notifyCertificateRenewed: async (n: string) => { notified.push(['renewed', n]); },
  notifyCertificateRenewalFailed: async (n: string, e: string) => { notified.push(['failed', n, e]); },
}));

const { buildDnsPort } = await import('../src/services/certSocle/dnsPort.js');
const { issueCertificate, ORPHAN_AGE_MS } = await import('../src/services/certSocle/issuer.js');
const { withIssuanceLock } = await import('../src/services/certSocle/issuanceLock.js');
const { renewDue, renewalHealth } = await import('../src/services/certSocle/certRenewal.js');
const { alertFilesModeWithoutIssuer } = await import('../src/services/scheduler/certRenewalTask.js');
const { stagingWhereProductionExpected, importDirectoryMismatch } = await import('../src/services/certSocle/directoryGuard.js');
const { LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING } = await import('../src/services/certSocle/certDirectory.js');

const old = new Date(Date.now() - ORPHAN_AGE_MS - 60_000);
const rec = (id: string, credentialId: string, createdAt = old) => ({ id, credentialId, zone: 'example.com', fqdn: `_acme-challenge.${id}.example.com`, value: `v-${id}`, createdAt });
beforeEach(() => {
  db.records = []; db.creds = new Map(); db.certs = []; db.updates = []; deleted.length = 0; notified.length = 0; providerFails = false;
  db.settings = { masterTlsSource: 'TRAEFIK_ACME', acmeServer: LETSENCRYPT_PRODUCTION };
});
afterEach(() => { delete process.env.EXP02_WILDCARD_ISSUER; delete process.env.CERTS_ACME_DIRECTORY; });

describe('lot C1 — challenge cleanup', () => {
  it('a deleted or inactive credential: the row is forgotten, the live one deleted at the provider, nothing throws', async () => {
    db.creds.set('live', { id: 'live', isActive: true }); db.creds.set('off', { id: 'off', isActive: false });
    db.records = [rec('a', 'gone'), rec('b', 'off'), rec('c', 'live')];
    await (await buildDnsPort()).cleanupAll();
    expect([db.records, deleted]).toEqual([[], ['v-c']]);
  });
  it('a transient provider error keeps the row for the next run', async () => {
    db.creds.set('live', { id: 'live', isActive: true }); db.records = [rec('a', 'live')]; providerFails = true;
    await expect((await buildDnsPort()).cleanupAll()).resolves.toBeUndefined();
    expect(db.records.map((r) => r.id)).toEqual(['a']);
  });
  it("scopes: the run's own values; crash orphans only — never another run's fresh TXT; never a consumer's", async () => {
    db.creds.set('live', { id: 'live', isActive: true });
    db.records = [rec('mine', 'live', new Date()), rec('other', 'live', new Date()), rec('orphan', 'live')];
    const port = await buildDnsPort();
    await port.cleanupAll({ values: ['v-mine'] });
    expect(db.lastWhere).toMatchObject({ consumerId: null });
    await port.cleanupAll({ olderThanMs: ORPHAN_AGE_MS });
    expect([deleted, db.records.map((r) => r.id)]).toEqual([['v-mine', 'v-orphan'], ['other']]);
  });
  it('a failing orphan cleanup never fails the issuance; the final cleanup is scoped to its own values', async () => {
    const calls: unknown[] = [];
    const dns = {
      locate: async (id: string) => ({ record: id, fqdn: `_acme-challenge.${id}`, zone: 'example.com', credentialId: 'c', via: 'hub' as const }),
      publish: async () => {}, valuesPerNameserver: async () => [['ka']],
      cleanupAll: async (o?: unknown) => { calls.push(o); if (calls.length === 1) throw new Error('credential gone'); },
    };
    const acme = { prepare: async () => [{ identifier: 'a.example.com', type: 'dns-01' as const, token: 't', keyAuthorization: 'ka' }], finalize: async () => ({ certificate: 'C', privateKey: 'K' }) };
    expect(await issueCertificate({ acme, dns }, { names: ['a.example.com'], challenge: 'dns-01' })).toEqual({ certificate: 'C', privateKey: 'K' });
    expect(calls).toEqual([{ olderThanMs: ORPHAN_AGE_MS }, { values: ['ka'] }]);
  });
});

describe('lot C1 — issuance lock', () => {
  it('serializes callers (FIFO), a failure does not jam the queue', async () => {
    const order: string[] = [];
    const slow = (n: string, ms: number, fail = false) => withIssuanceLock(async () => { order.push(`${n}>`); await new Promise((r) => setTimeout(r, ms)); order.push(`<${n}`); if (fail) throw new Error(n); return n; });
    const r = await Promise.allSettled([slow('renewal', 30, true), slow('missing', 5), slow('agent', 1)]);
    expect(order).toEqual(['renewal>', '<renewal', 'missing>', '<missing', 'agent>', '<agent']);
    expect(r.map((x) => x.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
  });
});

describe('lot C1 — renewal is never silent', () => {
  it('a failure is recorded, notified and listed by renewalHealth; a success is notified', async () => {
    db.certs = [{ id: '1', nameKey: 'a.example.com', names: ['a.example.com'], challenge: 'DNS01', custody: 'CENTRAL', renewFailures: 0, notAfter: new Date() },
      { id: '2', nameKey: 'b.example.com', names: ['b.example.com'], challenge: 'DNS01', custody: 'CENTRAL', renewFailures: 0, notAfter: new Date() }];
    const issue = jest.fn(async (r: { names: string[] }) => { if (r.names[0].startsWith('a')) throw new Error('urn:acme:error:dns'); return {} as never; });
    expect(await renewDue({ issue, directory: 'd' })).toEqual({ due: 2, renewed: 1, failed: 1 });
    expect(notified).toEqual([['failed', 'a.example.com', 'urn:acme:error:dns'], ['renewed', 'b.example.com']]);
    expect(db.updates[0]).toMatchObject({ where: { id: '1' }, data: { renewFailures: 1, lastError: 'urn:acme:error:dns' } });
    db.certs = [{ nameKey: 'a.example.com', notAfter: new Date(0), renewFailures: 1, lastError: 'urn:acme:error:dns', nextAttemptAt: null }];
    expect(await renewalHealth('d')).toEqual([{ names: 'a.example.com', notAfter: new Date(0), renewFailures: 1, lastError: 'urn:acme:error:dns', nextAttemptAt: null }]);
  });
  it('files mode with the issuer OFF → alert (log + notification); issuer on, or TRAEFIK_ACME → silent', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(await alertFilesModeWithoutIssuer()).toBe(false);
    db.settings.masterTlsSource = 'CD_FILES';
    expect(await alertFilesModeWithoutIssuer()).toBe(true);
    expect(notified[0][0]).toBe('failed');
    process.env.EXP02_WILDCARD_ISSUER = '1';
    expect(await alertFilesModeWithoutIssuer()).toBe(false);
    err.mockRestore();
  });
});

describe('lot C1 — ACME directory guard', () => {
  it('staging refused where the Master issues from production, or production rows exist; Pebble / production fine', async () => {
    process.env.CERTS_ACME_DIRECTORY = 'staging';
    expect(await stagingWhereProductionExpected()).toMatch(/CERTS_ACME_DIRECTORY=production/);
    db.settings.acmeServer = LETSENCRYPT_STAGING;
    expect(await stagingWhereProductionExpected()).toBeNull();
    db.certs = [{ directory: LETSENCRYPT_PRODUCTION }];
    expect(await stagingWhereProductionExpected()).toMatch(/1 production certificate/);
    process.env.CERTS_ACME_DIRECTORY = 'production';
    expect(await stagingWhereProductionExpected()).toBeNull();
    process.env.CERTS_ACME_DIRECTORY = 'https://pebble:14000/dir';
    expect(await stagingWhereProductionExpected()).toBeNull();
  });
  it('import: certificates of another directory are a mismatch', () => {
    process.env.CERTS_ACME_DIRECTORY = 'staging';
    expect(importDirectoryMismatch([LETSENCRYPT_STAGING])).toBeNull();
    expect(importDirectoryMismatch([LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING])).toMatch(/acme-v02.*would not be served/);
  });
});
