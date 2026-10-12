/**
 * Lot C3 (core parts, fakes): a certificate belongs to its holder — saveIssued keys it by owner (a
 * consumer's never overwrites CD's, nor another's); the daily renewal issues a consumer's row only while
 * that consumer is not revoked and still holds every name (else recorded, re-checked a day later).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { TEST_CERT_LONG_PEM } from './helpers/testCert.js';

type Row = Record<string, any>;
const db = { upserts: [] as Row[], rows: [] as Row[], consumer: null as Row | null, updates: [] as Row[], domains: [] as string[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  issuedCertificate: {
    upsert: async (a: Row) => { db.upserts.push(a); return { id: 'r', ...a.create }; },
    findMany: async () => db.rows,
    update: async (a: Row) => { db.updates.push(a); return a; },
  },
  certConsumer: { findUnique: async () => db.consumer },
  domain: { findMany: async () => db.domains.map((name) => ({ name })) },
} }));
jest.unstable_mockModule('../src/services/notification/eventNotifiers.js', () => ({ notifyCertificateRenewed: async () => {}, notifyCertificateRenewalFailed: async () => {} }));
const { saveIssued } = await import('../src/services/certSocle/certStore.js');
const { renewDue } = await import('../src/services/certSocle/certRenewal.js');

beforeEach(() => { db.upserts = []; db.updates = []; db.rows = []; db.consumer = null; db.domains = ['a.example.test']; });

describe('lot C3 — one row per holder', () => {
  it('CD\'s row keyed by owner ""; a consumer\'s by its id (same names, same directory, two rows)', async () => {
    await saveIssued({ names: ['a.example.test', '*.a.example.test'], directory: 'd', challenge: 'DNS01', custody: 'ISOLATED', certificate: TEST_CERT_LONG_PEM });
    await saveIssued({ names: ['a.example.test', '*.a.example.test'], directory: 'd', challenge: 'DNS01', custody: 'ISOLATED', certificate: TEST_CERT_LONG_PEM, consumerId: 'agent-1' });
    expect(db.upserts.map((u) => u.where.nameKey_directory_owner.owner)).toEqual(['', 'agent-1']);
    expect(db.upserts.map((u) => u.create.owner)).toEqual(['', 'agent-1']);
  });
});

describe('lot C3 — renewal of a consumer\'s row', () => {
  const row = { id: 'r1', nameKey: 'a.example.test', names: ['a.example.test'], challenge: 'DNS01', custody: 'CENTRAL', consumerId: 'agent-1', renewFailures: 0 };
  it('revoked consumer, or a name no longer in its perimeter → nothing issued, recorded, re-checked in a day', async () => {
    const issue = jest.fn(async () => ({}) as never);
    for (const consumer of [{ revokedAt: new Date(), domains: [{ domain: { name: 'a.example.test' } }] }, { revokedAt: null, domains: [] }]) {
      db.rows = [row]; db.consumer = consumer; db.updates = [];
      expect(await renewDue({ issue, directory: 'd' })).toMatchObject({ renewed: 0, failed: 0 });
      expect(db.updates[0]).toMatchObject({ where: { id: 'r1' }, data: { lastError: expect.stringMatching(/not renewed/), nextAttemptAt: expect.any(Date) } });
    }
    expect(issue).not.toHaveBeenCalled();
  });
  it('still holding every name → renewed for that consumer', async () => {
    db.rows = [row]; db.consumer = { revokedAt: null, domains: [{ domain: { name: 'a.example.test' } }] };
    const issue = jest.fn(async () => ({}) as never);
    expect(await renewDue({ issue, directory: 'd' })).toMatchObject({ renewed: 1 });
    expect(issue).toHaveBeenCalledWith(expect.objectContaining({ consumerId: 'agent-1' }), expect.anything());
  });
});
