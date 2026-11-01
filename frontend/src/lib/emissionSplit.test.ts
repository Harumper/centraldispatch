// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot IA-4a — the issuance split (C1) and the « no hub » advice (B5), pure. */
import { describe, it, expect } from 'vitest';
import { emissionSplit, noHubAdvice } from './emissionSplit';

const d = (o: Record<string, unknown> = {}) => ({ certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', acmeCredentialId: null, ...o });

describe('emissionSplit', () => {
  it('hub (DNS-01, no own credential) · direct (DNS-01, own credential) · HTTP-01; a domain without TLS counts nowhere', () => {
    expect(emissionSplit([d(), d(), d({ acmeCredentialId: 'c1' }), d({ certMode: 'HTTP_PER_HOST' }), d({ certificateType: 'NONE' })])).toEqual({ hub: 2, direct: 1, http: 1 });
  });
});

describe('noHubAdvice (B5)', () => {
  const split = { hub: 0, direct: 2, http: 0 };
  it('no hub + direct domains: a warning with the Master\'s own ACME, an information with CD\'s files', () => {
    expect(noHubAdvice(split, false, 'TRAEFIK_ACME')).toBe('warn');
    expect(noHubAdvice(split, false, undefined)).toBe('warn');
    expect(noHubAdvice(split, false, 'CD_FILES')).toBe('info');
  });
  it('a hub configured, or no direct domain: nothing to say', () => {
    expect(noHubAdvice(split, true, 'TRAEFIK_ACME')).toBeNull();
    expect(noHubAdvice({ hub: 3, direct: 0, http: 1 }, false, 'TRAEFIK_ACME')).toBeNull();
  });
});
