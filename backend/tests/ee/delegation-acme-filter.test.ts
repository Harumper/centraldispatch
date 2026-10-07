// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Delegation D2 — the strict ACME line filter for a client (pure): a line passes only if it is
 * an ACME line naming the requested domain (or a host under it) and naming no domain outside
 * the client's perimeter; host ownership = the LONGEST known domain the host falls under.
 */
import { describe, it, expect } from '@jest/globals';

const { clientAcmeLines, ownerOf, hostsIn } = await import('../../src/ee/delegation/acmeLogFilter.js');
const L = (...messages: string[]) => messages.map((message) => ({ type: 'stdout', message }));
const msgs = (lines: Array<{ message: string }>) => lines.map((l) => l.message);
const known = ['alpha.test', 'beta.test', 'shop.alpha.test', 'alpha.test.evil.net'];

describe('host ownership', () => {
  it('longest suffix wins; look-alikes are not owned', () => {
    expect(ownerOf('app.alpha.test', known)).toBe('alpha.test');
    expect(ownerOf('x.shop.alpha.test', known)).toBe('shop.alpha.test');
    expect(ownerOf('notalpha.test', known)).toBeNull();
    expect(ownerOf('alpha.test.evil.net', known)).toBe('alpha.test.evil.net');
  });
  it('wildcards and leading dots are normalized', () => {
    expect(hostsIn('cert for *.alpha.test and .beta.test')).toEqual(['alpha.test', 'beta.test']);
  });
});

describe('clientAcmeLines (client A owns alpha.test only)', () => {
  const f = { domain: 'alpha.test', mine: ['alpha.test'], known };
  it('keeps ACME lines about its domain and hosts under it', () => {
    expect(msgs(clientAcmeLines(L('[alpha.test] acme: Obtaining certificate', 'acme: DNS-01 for *.app.alpha.test', 'acme: challenge for ALPHA.TEST'), f)))
      .toEqual(['[alpha.test] acme: Obtaining certificate', 'acme: DNS-01 for *.app.alpha.test', 'acme: challenge for ALPHA.TEST']);
  });
  it('drops other clients\' lines, a nested domain owned by another client, look-alikes, mixed lines, e-mails', () => {
    expect(clientAcmeLines(L(
      '[beta.test] acme: Obtaining certificate',
      'acme: error for *.shop.alpha.test: rateLimited',
      'acme: certificate for notalpha.test',
      'acme: certificate for alpha.test.evil.net',
      'Unable to obtain ACME certificate for domains alpha.test,beta.test',
      'acme: account admin@beta.test renewing alpha.test',
    ), f)).toEqual([]);
  });
  it('drops non-ACME lines, even about its own domain, and lines naming no domain', () => {
    expect(clientAcmeLines(L('Router web@file uses alpha.test', 'acme: Registering account', 'legolib: [INFO] acme: Done'), f)).toEqual([]);
  });
  it('a line naming two domains of the SAME client passes', () => {
    const g = { domain: 'alpha.test', mine: ['alpha.test', 'beta.test'], known };
    expect(msgs(clientAcmeLines(L('acme: certificate for domains alpha.test,beta.test'), g))).toEqual(['acme: certificate for domains alpha.test,beta.test']);
  });
});
