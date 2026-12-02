// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — reading Traefik's acme.json files for the import WITHOUT re-issuance
 * (pure): names from the certificate's SAN (not the stored `domain`), the ACME directory from the
 * account URI (Let's Encrypt prod / staging, the configured CA; unknown CA refused), the
 * challenge from the resolver, expired or key-less entries skipped with the reason.
 */
import { describe, it, expect } from '@jest/globals';
import { TEST_CERT_PEM, TEST_CERT_NOT_AFTER } from './helpers/testCert.js';
const { parseAcmeJson, directoryForAccount } = await import('../src/services/certSocle/master/acmeImport.js');
const { LETSENCRYPT_PRODUCTION, LETSENCRYPT_STAGING } = await import('../src/services/certSocle/certDirectory.js');

const b64 = (s: string) => Buffer.from(s).toString('base64');
const KEY = '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n';
const entry = (main: string, key = KEY) => ({ domain: { main, sans: ['ignored.example'] }, certificate: b64(TEST_CERT_PEM), key: b64(key), Store: 'default' });
const doc = {
  letsencrypt: { Account: { Email: 'ops@x', Registration: { uri: 'https://acme-v02.api.letsencrypt.org/acme/acct/1' } }, Certificates: [entry('a.example.test'), entry('nokey.example.test', 'garbage')] },
  'letsencrypt-http': { Account: { Registration: { uri: 'https://acme-staging-v02.api.letsencrypt.org/acme/acct/2' } }, Certificates: [entry('b.example.test')] },
  'letsencrypt-dns-cloudflare': { Account: { Registration: { uri: 'https://ca.other.example/acme/acct/3' } }, Certificates: [entry('c.example.test')] },
};
const opts = (now: string) => ({ current: LETSENCRYPT_STAGING, configured: null, challengeType: 'HTTP', now: new Date(now) });

describe('acme.json parsing', () => {
  it('a valid certificate → its SAN names, the directory of its account, the challenge of its resolver', () => {
    const { candidates } = parseAcmeJson('/x/acme.json', JSON.stringify(doc), opts('2026-03-01T00:00:00Z'));
    expect(candidates.map((c) => [c.resolver, c.names, c.directory, c.challenge, c.notAfter.toISOString()])).toEqual([
      ['letsencrypt', ['*.a.example.test', 'a.example.test'], LETSENCRYPT_PRODUCTION, 'DNS01', TEST_CERT_NOT_AFTER], // wildcard → DNS-01
      ['letsencrypt-http', ['*.a.example.test', 'a.example.test'], LETSENCRYPT_STAGING, 'DNS01', TEST_CERT_NOT_AFTER],
    ]);
    expect(candidates[0].privateKey).toBe(KEY);
  });
  it('skipped, with the reason: no usable key, unknown CA, expired', () => {
    expect(parseAcmeJson('/x/acme.json', JSON.stringify(doc), opts('2026-03-01T00:00:00Z')).skipped.map((s) => [s.what, s.reason.split(' (')[0]])).toEqual([
      ['acme.json/letsencrypt/nokey.example.test', 'no certificate / key'],
      ['acme.json/letsencrypt-dns-cloudflare/c.example.test', 'unknown ACME CA'],
    ]);
    const late = parseAcmeJson('/x/acme.json', JSON.stringify(doc), opts('2026-05-01T00:00:00Z'));
    expect([late.candidates.length, late.skipped.filter((s) => s.reason.startsWith('expired')).length]).toEqual([0, 2]);
  });
  it('the account URI → its directory: LE production / staging, the current or configured CA, else unknown', () => {
    expect(directoryForAccount('https://acme-v02.api.letsencrypt.org/acme/acct/9', LETSENCRYPT_STAGING, null)).toBe(LETSENCRYPT_PRODUCTION);
    expect(directoryForAccount('https://cd-pebble:14000/my-account/1', 'https://cd-pebble:14000/dir', null)).toBe('https://cd-pebble:14000/dir');
    expect(directoryForAccount('https://ca.corp/acme/acct/1', LETSENCRYPT_STAGING, 'https://ca.corp/directory')).toBe('https://ca.corp/directory');
    expect(directoryForAccount('https://ca.corp/acme/acct/1', LETSENCRYPT_STAGING, null)).toBeNull();
    expect(directoryForAccount(undefined, LETSENCRYPT_STAGING, 'https://ca.corp/directory')).toBe('https://ca.corp/directory');
  });
});
