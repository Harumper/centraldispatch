// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A — the `certsLocate` diagnostic: READ ONLY by default (locate only: no TXT written); one line per
 * name with where the TXT would go and which credential (its name, never a secret); with --write-probe,
 * one real TXT per DISTINCT target (all the delegated domains share one), seen then withdrawn by value.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const calls: string[] = [];
const target = { record: '_acme-challenge.epsilon.example.test', fqdn: '_acme-challenge.example.net', zone: 'example.net', credentialId: 'c1', via: 'delegation' as const };
let served: string[] = [];
jest.unstable_mockModule('../src/services/certSocle/dnsPort.js', () => ({ buildDnsPort: async () => ({
  locate: async (n: string) => { calls.push(`locate:${n}`); if (n === 'nope.org') throw new Error('nope.org: not delegated by CNAME'); return { ...target, record: `_acme-challenge.${n.replace(/^\*\./, '')}` }; },
  publish: async (_t: unknown, v: string) => { calls.push('publish'); served = [v]; },
  valuesPerNameserver: async () => [served, served],
  cleanupAll: async (o: { values: string[] }) => { calls.push(`cleanup:${o.values.length}`); served = []; },
}) }));
jest.unstable_mockModule('../src/services/certSocle/certPlanner.js', () => ({ masterPerimeterPlan: async () => [{ names: ['*.epsilon.example.test', 'epsilon.example.test'], challenge: 'DNS01' }, { names: ['*.chi.example.test', 'chi.example.test'], challenge: 'DNS01' }, { names: ['web.http.fr'], challenge: 'HTTP01' }] }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { dnsCredential: { findMany: async () => [{ id: 'c1', name: 'main-hub', provider: 'OVH' }] } } }));
const { main } = await import('../src/cli/certsLocate.js');

let out: string[] = [];
beforeEach(() => { calls.length = 0; out = []; jest.spyOn(console, 'log').mockImplementation((m: string) => { out.push(m); }); });

describe('lot A — certsLocate', () => {
  it('read only by default: every DNS-01 name of the perimeter located, nothing written; the credential by name', async () => {
    expect(await main([])).toBe(0);
    expect(calls).toEqual(['locate:*.chi.example.test', 'locate:*.epsilon.example.test', 'locate:chi.example.test', 'locate:epsilon.example.test']);
    expect(out.join('\n')).toMatch(/\*\.epsilon\.example\.test\s+delegation\s+TXT _acme-challenge\.example\.net\s+zone example\.net\s+credential main-hub \(OVH\)/);
    expect(out.at(-1)).toBe('\n4 name(s), 0 without a DNS-01 path, 1 distinct TXT target(s)');
  });
  it('a name without a DNS-01 path is reported and exits 2', async () => {
    expect(await main(['nope.org', 'epsilon.example.test'])).toBe(2);
    expect(out.join('\n')).toMatch(/nope\.org\s+NO PATH\s+nope\.org: not delegated by CNAME/);
  });
  it('--write-probe: ONE TXT for the shared target — written, seen on every NS, withdrawn by its value', async () => {
    expect(await main(['--write-probe'])).toBe(0);
    expect(calls.filter((c) => !c.startsWith('locate'))).toEqual(['publish', 'cleanup:1']);
    expect(out.at(-1)).toBe('probe _acme-challenge.example.net (zone example.net): written, served by every authoritative NS, withdrawn');
  });
});
