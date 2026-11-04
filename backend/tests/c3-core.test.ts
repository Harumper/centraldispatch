/**
 * Lot C3 (core parts, fakes): a certificate belongs to its holder — saveIssued keys it by owner (a
 * consumer's never overwrites CD's, nor another's); lot E4: the daily renewal renews CD's own rows only — a
 * consumer's row (none left) is excluded by the query, never renewed in CD's name.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { TEST_CERT_LONG_PEM } from './helpers/testCert.js';

type Row = Record<string, any>;
const db = { upserts: [] as Row[], rows: [] as Row[], consumer: null as Row | null, updates: [] as Row[], domains: [] as string[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  issuedCertificate: {
    upsert: async (a: Row) => { db.upserts.push(a); return { id: 'r', ...a.create }; },
    findMany: async (a: Row) => db.rows.filter((r) => a?.where?.consumerId !== null || !r.consumerId), // honours `consumerId: null` like the database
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

describe('lot E4 — the renewal renews CD\'s own rows only', () => {
  const cd = { id: 'c', nameKey: 'b.example.test', names: ['b.example.test'], challenge: 'DNS01', custody: 'CENTRAL', consumerId: null, renewFailures: 0 };
  const consumers = { id: 'r1', nameKey: 'a.example.test', names: ['a.example.test'], challenge: 'DNS01', custody: 'CENTRAL', consumerId: 'agent-1', renewFailures: 0 };
  it('a consumer\'s row is never renewed in CD\'s name (excluded by the query); the CD row next to it is renewed, as before', async () => {
    db.rows = [consumers, cd]; db.updates = [];
    const issue = jest.fn(async () => ({}) as never);
    expect(await renewDue({ issue, directory: 'd' })).toMatchObject({ due: 1, renewed: 1, failed: 0 });
    expect(issue).toHaveBeenCalledTimes(1);
    expect(issue).toHaveBeenCalledWith({ names: ['b.example.test'], challenge: 'DNS01', custody: 'CENTRAL' }, { directory: 'd' });
    expect(db.updates).toEqual([]);
  });
});
