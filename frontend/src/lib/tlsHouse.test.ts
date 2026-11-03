// SPDX-License-Identifier: AGPL-3.0-or-later
/** Maison TLS — the per-domain aggregation, built only on the existing rules (certLock, servicePosture, recommender). */
import { describe, it, expect } from 'vitest';
import { domainTlsViews, coversDomain } from './tlsHouse';

const be = (host: string, protocol: string, over: Record<string, unknown> = {}) => ({ id: `j-${host}`, backendId: `b-${host}`, port: 8443, protocol, weight: 1, backend: { id: `b-${host}`, name: host, host }, ...over });
const route = (domainId: string) => ({ id: `r-${domainId}`, domainId, type: 'HTTP', enabled: true, tlsEnabled: true });
const domains = [
  { id: 'a', name: 'a.example.net', traefikId: 'm', certificateType: 'LETSENCRYPT', certCheckStatus: 'OK', certNotAfter: '2027-01-01T00:00:00Z', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', wafEnabled: true, wafMode: 'DETECT', wafLevel: 'LOW' },
  { id: 'b', name: 'b.example.net', traefikId: 'm', certificateType: 'LETSENCRYPT', certCheckStatus: 'EXPIRING', tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'HIGH' },
];
const services = [
  { id: 's1', name: 'web', routes: [route('a')], backends: [be('c.example.net', 'https')] },
  { id: 's2', name: 'legacy', routes: [route('a'), route('b')], backends: [be('10.0.0.5', 'http')] },
];
const instances = [{ id: 'm', name: 'master', role: 'MASTER', parentId: null }];
const cert = (names: string[], domain: { id: string; name: string } | null = null) => ({ id: names[0], names, cran: { domain } }) as never;

describe('domainTlsViews', () => {
  const [a, b] = domainTlsViews(domains as never, services as never, instances as never, [cert(['*.example.net']), cert(['other.test'])]);
  it('certificate: the lock tone of the domain\'s own check, its expiry, and the inventory certificates covering it', () => {
    expect([a.cert.tone, a.cert.notAfter, a.cert.managed.map((c) => c.id)]).toEqual(['ok', '2027-01-01T00:00:00Z', ['*.example.net']]);
    expect(b.cert.tone).toBe('warn');
  });
  it('axis A: the active termination and a handover while the wish differs', () => {
    expect(a.termination).toEqual({ wish: 'MASTER', active: 'MASTER', handover: false, backend: false });
    expect(b.termination).toEqual({ wish: 'DISPATCHER', active: 'MASTER', handover: true, backend: false });
  });
  it('the « Backend » target: every live HTTP route in passthrough (one left out, or none at all → not backend)', () => {
    const r = (over: Record<string, unknown>) => ({ id: 'r', type: 'HTTP', enabled: true, tlsPassthrough: true, ...over });
    const view = (routes: unknown[]) => domainTlsViews([{ ...domains[0], routes }] as never, [] as never, instances as never, [])[0].termination.backend;
    expect([view([r({}), r({ id: 'r2' })]), view([r({}), r({ id: 'r2', tlsPassthrough: false })]), view([]), view([r({}), r({ id: 't', type: 'TCP', tlsPassthrough: false })])]).toEqual([true, false, false, true]);
  });
  it('WAF: on with mode · level, or off (no stale mode shown)', () => {
    expect(a.waf).toEqual({ on: true, mode: 'DETECT', level: 'LOW' });
    expect(b.waf).toEqual({ on: false, mode: null, level: null });
  });
  it('axis B: only the services routed on THIS domain; the head is the weakest of their paths here', () => {
    expect(a.backend.services.map((s) => s.service.id)).toEqual(['s1', 's2']);
    expect(a.backend.head).toBe('clear'); // web verified + legacy clear → the weakest
    expect(b.backend.services.map((s) => s.service.id)).toEqual(['s2']);
    expect(domainTlsViews([{ ...domains[0], id: 'z' }] as never, services as never, instances as never)[0].backend).toEqual({ head: null, services: [] });
  });
  it('C4: a covering inventory certificate failing its renewal (or expired) → the « bad » tone, said', () => {
    const failing = { ...(cert(['*.example.net']) as object), state: 'FAILING' } as never;
    const [x] = domainTlsViews([domains[0]] as never, [], instances as never, [failing]);
    expect([x.cert.tone, x.cert.renewalFailing]).toEqual(['bad', true]);
    const [y] = domainTlsViews([domains[0]] as never, [], instances as never, [{ ...(cert(['*.example.net']) as object), state: 'VALID' } as never]);
    expect([y.cert.tone, y.cert.renewalFailing]).toEqual(['ok', false]);
  });
  it('a redundant covered row (bare name failing, a served healthy wildcard covering it) no longer makes the domain « failing »', () => {
    const base = { names: [], nameKey: '', directory: 'dir', owner: { kind: 'CD', consumerId: null } };
    const bare = { ...base, id: 'bare', names: ['a.example.net'], state: 'FAILING', fingerprint: '11', cran: { domain: { id: 'a', name: 'a.example.net' } } };
    const wild = { ...base, id: 'wild', names: ['*.example.net'], state: 'VALID', fingerprint: 'ABCDEF0123456789', cran: { domain: null } };
    const [x] = domainTlsViews([domains[0]] as never, [], instances as never, [bare, wild] as never, { servedFiles: ['a-ABCDEF012345.crt'] });
    expect(x.cert.renewalFailing).toBe(false);
    const [y] = domainTlsViews([domains[0]] as never, [], instances as never, [bare, { ...wild, state: 'EXPIRED' }] as never, { servedFiles: ['a-ABCDEF012345.crt'] });
    expect(y.cert.renewalFailing).toBe(true); // the cover is itself expired: a real failure, never masked
  });
  it('wildcard coverage is one label deep; a certificate tied to the domain counts', () => {
    expect(coversDomain(cert(['*.example.net']), 'x.example.net')).toBe(true);
    expect(coversDomain(cert(['*.example.net']), 'x.y.example.net')).toBe(false);
    expect(coversDomain(cert(['*.example.net']), 'example.net')).toBe(false);
    expect(coversDomain(cert(['elsewhere.test'], { id: 'a', name: 'a.example.net' }), 'a.example.net')).toBe(true);
  });
});
