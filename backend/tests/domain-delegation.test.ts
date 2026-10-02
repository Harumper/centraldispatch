/**
 * Lot 3 ACME — check-delegation: authoritative CNAME lookup of `_acme-challenge.<domain>`
 * against the hub zone, with the three shortcuts (local, hub-managed, no hub) and
 * the NS walk-up for sub-domains. Resolver and OVH are injected/mocked.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { checkDelegation } from '../src/services/acme/delegationCheck.js';
import { findAuthoritativeNameservers, resolveCnameAuthoritative, type ResolverPort } from '../src/services/acme/authoritativeResolver.js';

/** Fake DNS: NS only for the zones given; CNAME answers per nameserver IP. */
function fakeResolver(opts: { ns: Record<string, string[]>; cname: Record<string, Record<string, string[]>> }): ResolverPort {
  return {
    resolveNs: async (name) => { const h = opts.ns[name]; if (!h) throw new Error(`ENOTFOUND ${name}`); return h; },
    resolve4: async (host) => [`10.0.0.${host.length}`],
    resolveCnameOn: async (ip, name) => { const v = opts.cname[ip]?.[name]; if (!v) throw new Error('ENODATA'); return v; },
    resolveTxtOn: async () => { throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' }); },
    resolve4On: async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); },
  };
}
const NS = { 'example.net': ['dns1.ovh', 'ns1.ovh'] };           // ips 10.0.0.8 / 10.0.0.7
const deps = (over: Partial<Parameters<typeof checkDelegation>[1]> = {}) => ({
  hubZone: 'example.test', isLocalDomain: (n: string) => n.endsWith('.lan'), listHubZones: async () => ['example.test'],
  resolver: fakeResolver({ ns: NS, cname: {} }), ...over,
});

describe('checkDelegation', () => {
  it('CNAME present on every authoritative NS → delegated, with the expected/found pair', async () => {
    const r = await checkDelegation('example.net', deps({ resolver: fakeResolver({ ns: NS, cname: {
      '10.0.0.8': { '_acme-challenge.example.net': ['_acme-challenge.example.com.'] },
      '10.0.0.7': { '_acme-challenge.example.net': ['_acme-challenge.example.test'] },
    } }) }));
    expect(r).toMatchObject({ name: 'example.net', delegated: true, expectedCname: '_acme-challenge.example.test', foundCname: '_acme-challenge.example.test', managedByHub: false, local: false, warning: null });
    expect(r.nameservers).toEqual(['dns1.ovh', 'ns1.ovh']);
  });

  it('CNAME missing (or only on one NS) → not delegated, expected CNAME still given', async () => {
    const missing = await checkDelegation('example.net', deps());
    expect(missing).toMatchObject({ delegated: false, foundCname: null, expectedCname: '_acme-challenge.example.test', warning: null });
    const partial = await checkDelegation('example.net', deps({ resolver: fakeResolver({ ns: NS, cname: { '10.0.0.8': { '_acme-challenge.example.net': ['_acme-challenge.example.test'] } } }) }));
    expect(partial.delegated).toBe(false);
  });

  it('CNAME pointing elsewhere → not delegated, found value reported', async () => {
    const r = await checkDelegation('example.net', deps({ resolver: fakeResolver({ ns: NS, cname: {
      '10.0.0.8': { '_acme-challenge.example.net': ['_acme-challenge.other.fr'] }, '10.0.0.7': { '_acme-challenge.example.net': ['_acme-challenge.other.fr'] },
    } }) }));
    expect(r).toMatchObject({ delegated: false, foundCname: '_acme-challenge.other.fr' });
  });

  it('sub-domain: NS discovered by walking up the labels', async () => {
    const r = await findAuthoritativeNameservers('app.lab.example.net', fakeResolver({ ns: NS, cname: {} }));
    expect(r.zone).toBe('example.net');
    const c = await resolveCnameAuthoritative('_acme-challenge.app.example.net', fakeResolver({ ns: NS, cname: {} }));
    expect(c.values).toEqual([]);
  });

  it('local-suffix domain → skipped (no public zone), no DNS at all', async () => {
    const resolver = fakeResolver({ ns: {}, cname: {} });
    const r = await checkDelegation('nas.lan', deps({ resolver }));
    expect(r).toMatchObject({ local: true, delegated: true, expectedCname: null });
  });

  it('domain inside a zone of the hub account → managed, no CNAME needed', async () => {
    const r = await checkDelegation('app.example.test', deps({ resolver: fakeResolver({ ns: {}, cname: {} }) }));
    expect(r).toMatchObject({ managedByHub: true, delegated: true, expectedCname: null });
  });

  it('no hub zone configured → passable warning, nothing resolved', async () => {
    const r = await checkDelegation('example.net', deps({ hubZone: null, listHubZones: null }));
    expect(r.delegated).toBe(false);
    expect(r.expectedCname).toBeNull();
    expect(r.warning).toMatch(/no delegation zone configured/);
  });

  it('OVH slow → hub zones unverified (warning) but the CNAME check still runs; NS failure → warning', async () => {
    const r = await checkDelegation('example.net', deps({ listHubZones: () => new Promise(() => {}), listTimeoutMs: 20 }));
    expect(r.warning).toMatch(/hub zones could not be listed/);
    expect(r.expectedCname).toBe('_acme-challenge.example.test');
    const nsFail = await checkDelegation('unknown.example', deps({ resolver: fakeResolver({ ns: {}, cname: {} }) }));
    expect(nsFail.warning).toMatch(/DNS lookup failed/);
  });
});

describe('GET /domains/check-delegation (route)', () => {
  it('validates the name and wires settings + credential', async () => {
    jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
      appSettings: { findUnique: async () => ({ id: 'default', acmeDelegationZone: 'example.test', acmeCredentialId: null }) },
      dnsCredential: { findUnique: async () => null },
    } }));
    jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { isLocalDomain: (n: string) => n.endsWith('.lan') } }));
    jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains: async () => [] } }));
    jest.unstable_mockModule('../src/services/acme/authoritativeResolver.js', () => ({
      nodeResolverPort: () => fakeResolver({ ns: NS, cname: {} }),
      resolveCnameAuthoritative: async () => ({ zone: 'example.net', nameservers: ['dns1.ovh'], perNameserver: [[]], values: [] }),
      findAuthoritativeNameservers: async () => ({ zone: 'example.net', hosts: ['dns1.ovh'], ips: ['10.0.0.8'] }),
      classifyProbe: async () => 'nxdomain',
    }));
    jest.unstable_mockModule('../src/services/dns/blockerCheck.js', () => ({ checkBlocker: async () => ({}) }));
    const routes = (await import('../src/routes/domains/delegation.js')).default;
    const app = express(); app.use('/domains', routes);
    await request(app).get('/domains/check-delegation?name=not%20a%20domain').expect(400);
    const local = await request(app).get('/domains/check-delegation?name=nas.lan').expect(200);
    expect(local.body).toMatchObject({ local: true, delegated: true });
    const pub = await request(app).get('/domains/check-delegation?name=example.net').expect(200);
    expect(pub.body).toMatchObject({ delegated: false, expectedCname: '_acme-challenge.example.test', hubZone: 'example.test' });
  });
});
