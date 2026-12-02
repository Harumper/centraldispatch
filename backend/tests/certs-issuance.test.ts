// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle (lot 1) — issueAndStore: off without the flag; rate-limited BEFORE the ACME
 * server is reached; every attempt logged (success and failure); a CENTRAL certificate stored
 * with its key ENCRYPTED (decryptable), its leaf facts parsed; an ISOLATED one never carries a key.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { TEST_CERT_PEM, TEST_CERT_FINGERPRINT, TEST_CERT_NOT_AFTER, TEST_CERT_NOT_BEFORE } from './helpers/testCert.js';

const state = { counts: { domain: 0, failed: 0, consumer: 0 }, logs: [] as Array<Record<string, unknown>>, saved: [] as Array<Record<string, unknown>>, stored: null as Record<string, unknown> | null };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: { findMany: async () => [{ name: 'example.test' }] },
  certIssuanceLog: {
    count: async ({ where }: { where: { ok?: boolean; consumerId?: string } }) => (where.consumerId ? state.counts.consumer : where.ok === false ? state.counts.failed : state.counts.domain),
    create: async ({ data }: { data: Record<string, unknown> }) => { state.logs.push(data); },
  },
  issuedCertificate: {
    upsert: async ({ create }: { create: Record<string, unknown> }) => {
      state.saved.push(create);
      state.stored = { id: 'row-1', ...create, updatedAt: new Date(), notAfter: new Date(Date.now() + 89 * 86_400_000) }; // what the lock's idempotency check reads
      return { id: 'row-1', ...create };
    },
    findUnique: async () => state.stored, // lot C1
  },
} }));
const { issueAndStore } = await import('../src/services/certSocle/certIssuance.js');
const { centralKey } = await import('../src/services/certSocle/certStore.js');
const { RateLimitedError, LIMITS } = await import('../src/services/certSocle/rateLimit.js');
const { IssuerDisabledError } = await import('../src/services/certSocle/certDirectory.js');

const acme = (fail = false) => ({
  prepare: jest.fn(async (names: string[]) => names.map((n) => ({ identifier: n, type: 'dns-01' as const, token: 't', keyAuthorization: `ka-${n}` }))),
  finalize: jest.fn(async () => { if (fail) throw new Error('urn:acme:error:dns'); return { certificate: TEST_CERT_PEM, privateKey: '-----BEGIN PRIVATE KEY-----\nSECRET\n-----END PRIVATE KEY-----' }; }),
});
const dns = { locate: async (id: string) => ({ record: id, fqdn: `_acme-challenge.${id.replace('*.', '')}`, zone: 'example.test', credentialId: 'c', via: 'hub' as const }), publish: async () => {}, cleanupAll: async () => {}, valuesPerNameserver: async () => [['ka-*.a.example.test', 'ka-a.example.test']] };
const deps = (a = acme()) => ({ ports: { acme: a, dns }, directory: 'https://acme-staging-v02.api.letsencrypt.org/directory' });

beforeEach(() => { process.env.EXP02_WILDCARD_ISSUER = '1'; state.counts = { domain: 0, failed: 0, consumer: 0 }; state.logs = []; state.saved = []; state.stored = null; });
afterEach(() => { delete process.env.EXP02_WILDCARD_ISSUER; });

describe('issueAndStore', () => {
  it('flag off → refused before anything (no ACME call, no log)', async () => {
    delete process.env.EXP02_WILDCARD_ISSUER;
    const a = acme();
    await expect(issueAndStore({ names: ['a.example.test'] }, deps(a))).rejects.toThrow(IssuerDisabledError);
    expect([a.prepare.mock.calls.length, state.logs.length]).toEqual([0, 0]);
  });
  it('CENTRAL (default for CD): stored with the key ENCRYPTED and decryptable, leaf facts parsed, success logged', async () => {
    const r = await issueAndStore({ names: ['A.example.test', '*.a.example.test'] }, deps());
    const row = state.saved[0] as { nameKey: string; custody: string; keyEnc: string; fingerprint: string; notBefore: Date; notAfter: Date; challenge: string };
    expect([row.nameKey, row.custody, row.challenge, row.fingerprint]).toEqual(['*.a.example.test,a.example.test', 'CENTRAL', 'DNS01', TEST_CERT_FINGERPRINT]);
    expect([row.notBefore.toISOString(), row.notAfter.toISOString()]).toEqual([TEST_CERT_NOT_BEFORE, TEST_CERT_NOT_AFTER]);
    expect(row.keyEnc).not.toContain('SECRET');
    expect(centralKey(row)).toContain('SECRET');
    expect(state.logs).toEqual([expect.objectContaining({ nameKey: '*.a.example.test,a.example.test', baseDomain: 'example.test', ok: true })]);
    expect(r).toMatchObject({ id: 'row-1', custody: 'CENTRAL', fingerprint: TEST_CERT_FINGERPRINT });
  });
  it('ISOLATED: the public certificate only — no key stored', async () => {
    await issueAndStore({ names: ['a.example.test'], custody: 'ISOLATED' }, deps());
    expect((state.saved[0] as { keyEnc: unknown }).keyEnc).toBeNull();
  });
  it('a failed issuance is logged (ok: false, the reason) and rethrown; nothing stored', async () => {
    await expect(issueAndStore({ names: ['a.example.test'] }, deps(acme(true)))).rejects.toThrow(/acme:error:dns/);
    expect([state.saved.length, state.logs[0]]).toEqual([0, expect.objectContaining({ ok: false, error: expect.stringMatching(/acme:error:dns/) })]);
  });
  it('rate limits stop the attempt BEFORE the ACME server: per domain / week, failed per name set / hour (lot E4: same thresholds, same messages)', async () => {
    expect(LIMITS).toEqual({ perDomainWeek: 20, failedPerNameSetHour: 3 });
    for (const [counts, why] of [[{ domain: 20, failed: 0, consumer: 0 }, /20 issuance attempts in 7 days \(limit 20\)/], [{ domain: 0, failed: 3, consumer: 0 }, /3 failed attempts for this name set in the last hour \(limit 3\)/]] as const) {
      state.counts = { ...counts };
      const a = acme();
      await expect(issueAndStore({ names: ['a.example.test'] }, deps(a))).rejects.toThrow(RateLimitedError);
      await expect(issueAndStore({ names: ['a.example.test'] }, deps(a))).rejects.toThrow(why);
      expect(a.prepare).not.toHaveBeenCalled();
    }
    expect(state.logs).toEqual([]); // a refused attempt never reached Let's Encrypt: not counted
  });
  it('lot E4 counter-proof — just below each threshold the attempt goes through (19 / week, 2 failed / hour), logged without any consumer', async () => {
    state.counts = { domain: 19, failed: 2, consumer: 999 }; // the former per-consumer counter is no longer asked
    const a = acme();
    await issueAndStore({ names: ['a.example.test'] }, deps(a));
    expect(a.prepare).toHaveBeenCalled();
    expect(state.logs).toEqual([expect.objectContaining({ ok: true })]);
    expect(state.logs[0]).not.toHaveProperty('consumerId');
  });
  it('lot C1: concurrent requests for the same set are serialized — the second reuses what the first stored, ACME reached once', async () => {
    const a = acme();
    const [one, two] = await Promise.all([issueAndStore({ names: ['a.example.test'] }, deps(a)), issueAndStore({ names: ['a.example.test'] }, deps(a))]);
    expect([a.prepare.mock.calls.length, state.saved.length, one.id, two.id]).toEqual([1, 1, 'row-1', 'row-1']);
    await issueAndStore({ names: ['a.example.test'] }, deps(a)); // queued AFTER it was stored: a deliberate re-issue goes through
    expect(a.prepare.mock.calls.length).toBe(2);
  });
});
