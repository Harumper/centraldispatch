// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S1 — check-blocker: TXT presence on the parent label (authoritative NS),
 * non-cascade probe on the authoritative NS AND on public resolvers, reported separately.
 */
import { describe, it, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { checkBlocker, BLOCKER_TXT_VALUE } from '../src/services/dns/blockerCheck.js';
import { classifyProbe, type ResolverPort } from '../src/services/acme/authoritativeResolver.js';

const dnsErr = (code: string) => Object.assign(new Error(code), { code });
/** Fake DNS: NS per zone; TXT and A answers per server ip (public resolvers are servers too). */
function fake(opts: { ns: Record<string, string[]>; txt?: Record<string, Record<string, string[]>>; a?: Record<string, Record<string, string[]>> }): ResolverPort {
  return {
    resolveNs: async (n) => { const h = opts.ns[n]; if (!h) throw dnsErr('ENOTFOUND'); return h; },
    resolve4: async (host) => [`10.0.0.${host.length}`],
    resolveCnameOn: async () => { throw dnsErr('ENODATA'); },
    resolveTxtOn: async (ip, n) => { const v = opts.txt?.[ip]?.[n]; if (!v) throw dnsErr('ENODATA'); return v; },
    resolve4On: async (ip, n) => { const v = opts.a?.[ip]?.[n]; if (!v) throw dnsErr('ENOTFOUND'); return v; },
  };
}
const NS = { 'example.net': ['dns1.ovh', 'ns1.ovh'] }; // ips 10.0.0.8 / 10.0.0.7
const NAME = 'lab.example.net';
const PROBE = 'probe-x.lab.example.net';
const deps = (resolver: ResolverPort) => ({ resolver, probeLabel: () => 'probe-x', publicResolvers: ['1.1.1.1', '8.8.8.8'] });

describe('checkBlocker', () => {
  it('TXT on every authoritative NS + NXDOMAIN everywhere → ok, label/zone/expected TXT filled', async () => {
    const r = await checkBlocker('LAB.example.net.', deps(fake({ ns: NS, txt: { '10.0.0.8': { [NAME]: [BLOCKER_TXT_VALUE] }, '10.0.0.7': { [NAME]: [BLOCKER_TXT_VALUE] } } })));
    expect(r).toMatchObject({ name: NAME, label: 'lab', parentZone: 'example.net', expectedTxt: BLOCKER_TXT_VALUE, txtPresent: true, txtValue: BLOCKER_TXT_VALUE, cascadeAuthoritative: 'nxdomain', ok: true, warning: null });
    expect(r.cascadePublic).toEqual([{ resolver: '1.1.1.1', result: 'nxdomain' }, { resolver: '8.8.8.8', result: 'nxdomain' }]);
    expect(r.nameservers).toEqual(['dns1.ovh', 'ns1.ovh']);
    expect(r.probeName).toBe(PROBE);
  });

  it('TXT absent → txtPresent false, not ok (even with no leak yet)', async () => {
    const r = await checkBlocker(NAME, deps(fake({ ns: NS })));
    expect(r).toMatchObject({ txtPresent: false, txtValue: null, cascadeAuthoritative: 'nxdomain', ok: false });
  });

  it('cascade leaking on ONE public resolver → that resolver says leaks, the authoritative plane stays nxdomain, not ok', async () => {
    const r = await checkBlocker(NAME, deps(fake({ ns: NS,
      txt: { '10.0.0.8': { [NAME]: ['x'] }, '10.0.0.7': { [NAME]: ['x'] } },
      a: { '1.1.1.1': { [PROBE]: ['203.0.113.10'] } } })));
    expect(r.cascadePublic).toEqual([{ resolver: '1.1.1.1', result: 'leaks' }, { resolver: '8.8.8.8', result: 'nxdomain' }]);
    expect(r.cascadeAuthoritative).toBe('nxdomain');
    expect(r.ok).toBe(false);
  });

  it('wildcard answering on the authoritative NS → cascadeAuthoritative leaks', async () => {
    const r = await checkBlocker(NAME, deps(fake({ ns: NS, a: { '10.0.0.8': { [PROBE]: ['203.0.113.1'] }, '10.0.0.7': { [PROBE]: ['203.0.113.1'] } } })));
    expect(r.cascadeAuthoritative).toBe('leaks');
    expect(r.ok).toBe(false);
  });

  it('TXT on one NS only → propagating warning, txtPresent false; value still reported', async () => {
    const r = await checkBlocker(NAME, deps(fake({ ns: NS, txt: { '10.0.0.8': { [NAME]: ['x'] } } })));
    expect(r.txtPresent).toBe(false);
    expect(r.txtValue).toBe('x');
    expect(r.warning).toMatch(/propagating/);
  });

  it('apex → explicit warning; unknown parent zone → authoritative lookup failed, public plane still probed', async () => {
    const apex = await checkBlocker('example.net', deps(fake({ ns: NS })));
    expect(apex.warning).toMatch(/apex/);
    const unknown = await checkBlocker('lab.unknown.example', deps(fake({ ns: {} })));
    expect(unknown.warning).toMatch(/authoritative lookup failed/);
    expect(unknown.cascadePublic).toHaveLength(2);
    expect(unknown.cascadeAuthoritative).toBe('error');
  });

  it('classifyProbe: answers → leaks, ENOTFOUND/ENODATA → nxdomain, anything else → error', async () => {
    expect(await classifyProbe(async () => ['1.2.3.4'])).toBe('leaks');
    expect(await classifyProbe(async () => { throw dnsErr('ENOTFOUND'); })).toBe('nxdomain');
    expect(await classifyProbe(async () => { throw dnsErr('ENODATA'); })).toBe('nxdomain');
    expect(await classifyProbe(async () => { throw dnsErr('ETIMEOUT'); })).toBe('error');
  });
});

describe('GET /domains/check-blocker (route)', () => {
  it('validates the name and returns the service result', async () => {
    const { jest } = await import('@jest/globals');
    jest.unstable_mockModule('../src/config/database.js', () => ({ default: { appSettings: { findUnique: async () => null }, dnsCredential: { findUnique: async () => null } } }));
    jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { isLocalDomain: () => false } }));
    jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains: async () => [] } }));
    jest.unstable_mockModule('../src/services/acme/authoritativeResolver.js', () => ({
      nodeResolverPort: () => ({}), classifyProbe: async () => 'nxdomain',
      findAuthoritativeNameservers: async () => ({ zone: 'x', hosts: [], ips: [] }), resolveCnameAuthoritative: async () => ({ zone: 'x', nameservers: [], perNameserver: [], values: [] }),
    }));
    jest.unstable_mockModule('../src/services/dns/blockerCheck.js', () => ({
      checkBlocker: async (name: string) => ({ name, label: 'lab', parentZone: 'example.net', txtPresent: true, ok: true, cascadeAuthoritative: 'nxdomain', cascadePublic: [{ resolver: '1.1.1.1', result: 'nxdomain' }, { resolver: '8.8.8.8', result: 'nxdomain' }] }),
    }));
    const routes = (await import('../src/routes/domains/delegation.js')).default;
    const app = express(); app.use('/domains', routes);
    await request(app).get('/domains/check-blocker?name=bad%20name').expect(400);
    const res = await request(app).get('/domains/check-blocker?name=LAB.example.net').expect(200);
    expect(res.body).toMatchObject({ name: 'lab.example.net', label: 'lab', parentZone: 'example.net', txtPresent: true, ok: true });
    expect(res.body.cascadePublic.map((p: { resolver: string }) => p.resolver)).toEqual(['1.1.1.1', '8.8.8.8']);
  });
});
