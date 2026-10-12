/**
 * Lot C2-fiab — the guards (fakes for the database):
 *  - CENTRAL + HTTP_PER_HOST refused (the challenge would reach the Dispatcher, not CD);
 *  - HTTP-01 by a Dispatcher while its Master answers HTTP-01 → REFUSED (was a warning), including a
 *    per-host domain handed over while the Master still terminates it; files mode → fine;
 *  - the reverse: a per-host domain added on the Master side while Dispatchers pass their own HTTP-01;
 *  - STAGING where production is expected: termination refused, and Dispatchers / agents use production;
 *  - a Dispatcher whose broker identity drifted is recreated automatically.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

type Row = Record<string, any>;
const db = { instance: null as Row | null, settings: {} as Row, perHostCount: 0, dispatcherHttp01: [] as Row[], stored: null as Row | null, prodRows: 0, dispatchers: [] as Row[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  traefikInstance: { findUnique: async () => db.instance, findMany: async () => db.dispatchers },
  appSettings: { findUnique: async () => db.settings },
  domain: { count: async () => db.perHostCount, findMany: async () => db.dispatcherHttp01, findUnique: async () => db.stored },
  issuedCertificate: { count: async () => db.prodRows },
} }));
const { validateTermination } = await import('../src/services/traefik/dispatcherTls/validateTermination.js');
const { masterSideConflict } = await import('../src/services/traefik/dispatcherTls/http01Guard.js');
const { directoryFor } = await import('../src/services/certSocle/directoryGuard.js');
const { repairBrokerIdentities } = await import('../src/services/traefik/dispatcherTls/identityRepair.js');
const { registerCertBrokerHooks } = await import('../src/eeRegistry.js');
const { LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING } = await import('../src/services/certSocle/certDirectory.js');

const input = (over: Row = {}) => ({ tlsTermination: 'DISPATCHER', dispatcherCustody: 'ISOLATED', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', domainId: 'd1', ...over });
beforeEach(() => {
  db.instance = { id: 'disp', role: 'DISPATCHER', parentId: 'master', wafEnabled: false };
  db.settings = { masterTlsSource: 'TRAEFIK_ACME', acmeChallengeType: 'DNS', acmeServer: LETSENCRYPT_STAGING };
  db.perHostCount = 0; db.dispatcherHttp01 = []; db.stored = null; db.prodRows = 0; process.env.EXP02_WILDCARD_ISSUER = '1';
});
afterEach(() => { delete process.env.EXP02_WILDCARD_ISSUER; registerCertBrokerHooks(null); delete process.env.DELEGATION_ENABLED; });

describe('lot C2 — validateTermination', () => {
  it('CENTRAL + HTTP_PER_HOST refused; CENTRAL + DNS_WILDCARD fine', async () => {
    expect(await validateTermination(input({ dispatcherCustody: 'CENTRAL', certMode: 'HTTP_PER_HOST' }))).toEqual({ ok: false, error: expect.stringMatching(/needs DNS-01/) });
    expect(await validateTermination(input({ dispatcherCustody: 'CENTRAL' }))).toEqual({ ok: true });
  });
  it('HTTP-01 by the Dispatcher while the Master answers HTTP-01 → refused (not a warning); files mode → fine', async () => {
    db.perHostCount = 1;
    expect(await validateTermination(input())).toEqual({ ok: false, error: expect.stringMatching(/impossible here/) });
    db.settings.masterTlsSource = 'CD_FILES';
    expect(await validateTermination(input())).toEqual({ ok: true });
  });
  it('a per-host domain handed over while the Master still terminates it → refused; a re-save of one already at the Dispatcher → fine', async () => {
    expect((await validateTermination(input({ certMode: 'HTTP_PER_HOST' }))).ok).toBe(false);
    db.stored = { tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' };
    expect((await validateTermination(input({ certMode: 'HTTP_PER_HOST' }))).ok).toBe(true);
  });
  it('STAGING where production is expected → refused', async () => {
    db.settings.acmeServer = LETSENCRYPT_PRODUCTION;
    expect(await validateTermination(input())).toEqual({ ok: false, error: expect.stringMatching(/STAGING/) });
  });
});

describe('lot C2 — the Master side keeps the Dispatchers\' HTTP-01', () => {
  it('a per-host domain on the Master while a Dispatcher passes its own HTTP-01 → refused; DNS-01, files mode, none → fine', async () => {
    db.instance = { id: 'master', role: 'MASTER', parentId: null };
    db.dispatcherHttp01 = [{ name: 'lab.example.com', certMode: 'HTTP_PER_HOST' }];
    expect(await masterSideConflict({ traefikId: 'master', certMode: 'HTTP_PER_HOST', tlsTermination: 'MASTER' })).toMatch(/swallow the HTTP-01 challenges of lab\.example\.com/);
    expect(await masterSideConflict({ traefikId: 'master', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER' })).toBeNull();
    db.settings.masterTlsSource = 'CD_FILES';
    expect(await masterSideConflict({ traefikId: 'master', certMode: 'HTTP_PER_HOST', tlsTermination: 'MASTER' })).toBeNull();
    db.settings.masterTlsSource = 'TRAEFIK_ACME'; db.dispatcherHttp01 = [];
    expect(await masterSideConflict({ traefikId: 'master', certMode: 'HTTP_PER_HOST', tlsTermination: 'MASTER' })).toBeNull();
  });
});

describe('lot C2 — Dispatchers and agents never on STAGING where production is expected', () => {
  it('the Master on production → production; the Master on staging → the configured directory', () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect([directoryFor({ acmeServer: LETSENCRYPT_PRODUCTION }), directoryFor({}), directoryFor({ acmeServer: LETSENCRYPT_STAGING })]).toEqual([LETSENCRYPT_PRODUCTION, LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING]);
    process.env.CERTS_ACME_DIRECTORY = 'https://pebble:14000/dir';
    expect(directoryFor({ acmeServer: LETSENCRYPT_PRODUCTION })).toBe('https://pebble:14000/dir'); // a deliberate private CA
    delete process.env.CERTS_ACME_DIRECTORY; err.mockRestore();
  });
});

describe('lot C2 — a drifted broker identity is repaired, automatically', () => {
  it('recreates exactly the drifted broker-using Dispatchers', async () => {
    registerCertBrokerHooks({ dispatcherEnv: async () => [] }); process.env.DELEGATION_ENABLED = 'true';
    db.dispatchers = [{ id: 'a', role: 'DISPATCHER', parentId: 'm', containerName: 'traefik-a' }, { id: 'b', role: 'DISPATCHER', parentId: 'm', containerName: 'traefik-b' }];
    const recreated: string[] = [];
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await repairBrokerIdentities({ drifted: async (i) => i.id === 'b', recreate: async (id) => { recreated.push(id); } })).toEqual(['traefik-b']);
    expect(recreated).toEqual(['b']);
    warn.mockRestore();
  });
});
