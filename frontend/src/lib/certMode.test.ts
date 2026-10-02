// SPDX-License-Identifier: AGPL-3.0-or-later
/** Lot A4: per-host cert counting, wildcard-only detection, warnings and the local lock. */
import { describe, it, expect } from 'vitest';
import { perHostCertCount, onlyWildcardRoutes, certModeWarnings, isCertModeLocked, HTTP_PER_HOST_RATE_LIMIT_THRESHOLD } from './certMode';

const r = (subdomain: string, enabled = true) => ({ subdomain, enabled });

describe('certMode helpers', () => {
  it('perHostCertCount: root + distinct concrete sub-domains of enabled routes; wildcards and disabled routes ignored', () => {
    expect(perHostCertCount([])).toBe(1);
    expect(perHostCertCount([r('@'), r('app'), r('app'), r('api'), r('*'), r('*.x'), r('off', false)])).toBe(3);
  });
  it('onlyWildcardRoutes: true only when every enabled route is a wildcard', () => {
    expect(onlyWildcardRoutes([])).toBe(false);
    expect(onlyWildcardRoutes([r('*'), r('*.api')])).toBe(true);
    expect(onlyWildcardRoutes([r('*'), r('app')])).toBe(false);
    expect(onlyWildcardRoutes([r('@')])).toBe(false); // root is a concrete host
  });
  it('warnings: rate limit at the threshold, wildcard-only in per-host mode; hub missing in DNS mode only', () => {
    const many = Array.from({ length: HTTP_PER_HOST_RATE_LIMIT_THRESHOLD - 1 }, (_, i) => r(`s${i}`)); // + root = threshold
    expect(certModeWarnings({ certMode: 'HTTP_PER_HOST', routes: many, dns01Configured: false })).toEqual(['rateLimit']);
    expect(certModeWarnings({ certMode: 'HTTP_PER_HOST', routes: [r('*')], dns01Configured: true })).toEqual(['wildcardOnly']);
    expect(certModeWarnings({ certMode: 'HTTP_PER_HOST', routes: [r('app')], dns01Configured: false })).toEqual([]);
    expect(certModeWarnings({ certMode: 'DNS_WILDCARD', routes: [], dns01Configured: false })).toEqual(['dnsWithoutHub']);
    expect(certModeWarnings({ certMode: 'DNS_WILDCARD', routes: [], dns01Configured: true })).toEqual([]);
    expect(certModeWarnings({ certMode: 'DNS_WILDCARD', routes: [], dns01Configured: undefined })).toEqual([]); // unknown yet → no noise
  });
  it('lock: local suffix, Technitium zone, or zone requested in the wizard', () => {
    expect(isCertModeLocked({ localName: false })).toBe(false);
    expect(isCertModeLocked({ localName: true })).toBe(true);
    expect(isCertModeLocked({ localName: false, localZone: true })).toBe(true);
    expect(isCertModeLocked({ localName: false, setupLocalDns: true })).toBe(true);
  });
});
