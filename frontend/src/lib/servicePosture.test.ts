// SPDX-License-Identifier: AGPL-3.0-or-later
/** Track 2 brique 1 — the service posture: transitPath's last hop per path, the WEAKEST as head, neutral without a route. */
import { describe, it, expect } from 'vitest';
import { servicePosture, POSTURE_ORDER } from './servicePosture';
import type { TransitDomain, TransitInstance, TransitService } from './transitPath';

const master: TransitInstance = { id: 'm', name: 'master', parentId: null, entryPoints: [{ routingMode: 'HTTP' }, { routingMode: 'TCP_PASSTHROUGH' }] };
const disp: TransitInstance = { id: 'd', name: 'disp', parentId: 'm' };
const dispWaf: TransitInstance = { ...disp, wafEnabled: true, wafContainerName: 'waf-disp' };
const dom = (over: Partial<TransitDomain> = {}): TransitDomain => ({ id: 'dom', name: 'example.net', traefikId: 'd', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', ...over });
const domains = (...ds: TransitDomain[]) => new Map(ds.map((d) => [d.id, d]));
const be = (host: string, protocol = 'http', meshNodeId: string | null = null) => ({ backendId: `b-${host}`, port: 8443, protocol, backend: { id: `b-${host}`, name: host, host, meshNodeId } });
const svc = (over: Partial<TransitService> = {}): TransitService => ({ id: 's', name: 'web', routes: [{ domainId: 'dom', type: 'HTTP' }], backends: [be('app.example.net')], ...over });
const head = (s: TransitService, ds = domains(dom()), is: TransitInstance[] = [master, disp]) => servicePosture(s, ds, is).head;

describe('servicePosture — each posture gives its badge (last hop, deduced from the config)', () => {
  it('http → clear; https + skip → unverified; https public name → verified; https IP / local name → unverifiable; VPN → tunnel', () => {
    expect(head(svc())).toBe('clear');
    expect(head(svc({ insecureSkipVerify: true, backends: [be('app.example.net', 'https')] }))).toBe('unverified');
    expect(head(svc({ backends: [be('app.example.net', 'https')] }))).toBe('verified');
    expect(head(svc({ backends: [be('10.0.0.5', 'https')] }))).toBe('unverifiable');
    expect(head(svc({ backends: [be('nas.lan', 'https')] }))).toBe('unverifiable');
    expect(head(svc({ backends: [be('10.8.0.2', 'http', 'mesh-1')] }))).toBe('tunnel');
  });
  it('a TLS TCP route on a publishing Master → passthrough (the backend terminates)', () => {
    const s = svc({ routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled: true, serviceUrl: '10.0.0.9:5432' }] });
    expect(head(s, domains(dom({ traefikId: 'm' })))).toBe('passthrough');
  });
});

describe('servicePosture — the weakest wins, neutral when nothing can be judged', () => {
  it('multi-backend: one http among https verified → the head is clear, every path listed, drill-down to that entry', () => {
    const p = servicePosture(svc({ backends: [be('a.example.net', 'https'), be('10.0.0.7'), be('b.example.net', 'https')] }), domains(dom()), [master, disp]);
    expect(p.head).toBe('clear');
    expect(p.entries.map((e) => e.state)).toEqual(['verified', 'clear', 'verified']);
    expect(p.weakest).toMatchObject({ domainId: 'dom', target: '10.0.0.7:8443', state: 'clear' });
  });
  it('multi-route over two domains: the weakest across both', () => {
    const s = svc({ routes: [{ domainId: 'dom', type: 'HTTP' }, { domainId: 'dom2', type: 'HTTP' }], insecureSkipVerify: true, backends: [be('app.example.net', 'https')] });
    const p = servicePosture(s, domains(dom(), dom({ id: 'dom2', name: 'other.net' })), [master, disp]);
    expect(p.entries).toHaveLength(2);
    expect(p.head).toBe('unverified');
  });
  it('no route → noRoute (never a false « verified »); only unjudgeable paths (UDP, no instance) → unknown', () => {
    expect(head(svc({ routes: [] }))).toBe('noRoute');
    expect(head(svc({ routes: [{ domainId: 'dom', type: 'UDP' }] }))).toBe('unknown');
    expect(head(svc(), domains(dom({ traefikId: 'gone' })))).toBe('unknown');
    expect(servicePosture(svc({ routes: [] }), domains(dom()), [master]).weakest).toBeUndefined();
  });
  it('a passthrough past the Dispatcher\'s WAF is flagged', () => {
    const p = servicePosture(svc({ backends: [be('app.example.net', 'https')] }), domains(dom({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' })), [master, dispWaf]);
    expect(p.wafBypassed).toBe(true);
  });
  it('the order puts the open hole first, the fail-closed « unverifiable » after « unverified »', () => {
    expect(POSTURE_ORDER).toEqual(['clear', 'unverified', 'unverifiable', 'tunnel', 'passthrough', 'verified']);
  });
});

describe('servicePosture — brique 2: the probe MEASURES the https-verified hop (fresh), never moves on a failed probe', () => {
  const NOW = new Date('2026-10-15T12:00:00Z');
  const probed = (host: string, over: Record<string, unknown> = {}) => ({ ...be(host, 'https'), tlsProbedAt: '2026-10-14T10:00:00.000Z', tlsSpeaks: true, tlsChainValid: true, ...over });
  const one = (b: ReturnType<typeof probed>, over: Partial<TransitService> = {}) => servicePosture(svc({ backends: [b], ...over }), domains(dom()), [master, disp], NOW).entries[0];

  it('public name, chain valid → verified MEASURED (with the date); chain invalid → unverifiable measured (Traefik refuses)', () => {
    expect(one(probed('app.example.net'))).toMatchObject({ state: 'verified', measuredAt: '2026-10-14T10:00:00.000Z' });
    expect(one(probed('app.example.net', { tlsChainValid: false }))).toMatchObject({ state: 'unverifiable', measuredAt: expect.any(String) });
    expect(one(probed('app.example.net', { tlsSpeaks: false, tlsChainValid: null }))).toMatchObject({ state: 'unverifiable' });
  });
  it('an IP backend whose certificate does name that IP → verified measured (the deduction said unverifiable)', () => {
    expect(one(probed('10.0.0.5'))).toMatchObject({ state: 'verified', measuredAt: expect.any(String) });
  });
  it('no probe → deduced (no measuredAt); a stale probe → deduced again, flagged stale', () => {
    expect(one({ ...be('app.example.net', 'https') } as ReturnType<typeof probed>).measuredAt).toBeUndefined();
    expect(one(probed('10.0.0.5', { tlsProbedAt: '2026-09-01T00:00:00.000Z' }))).toMatchObject({ state: 'unverifiable', staleProbeAt: '2026-09-01T00:00:00.000Z' });
  });
  it('the freshness is configurable (backendProbeFreshDays): a 1-day-old probe is stale with 1 day, fresh with 7', () => {
    const b = probed('10.0.0.5', { tlsProbedAt: '2026-10-14T00:00:00.000Z' });
    expect(servicePosture(svc({ backends: [b] }), domains(dom()), [master, disp], NOW, 1).entries[0]).toMatchObject({ state: 'unverifiable', staleProbeAt: expect.any(String) });
    expect(servicePosture(svc({ backends: [b] }), domains(dom()), [master, disp], NOW, 7).entries[0]).toMatchObject({ state: 'verified', measuredAt: expect.any(String) });
  });
  it('a failed latest probe keeps the last measure (no drop to « unreachable »), and says so', () => {
    const e = one(probed('app.example.net', { tlsProbeAttemptAt: '2026-10-15T11:00:00.000Z', tlsProbeError: 'connect ECONNREFUSED' }));
    expect(e).toMatchObject({ state: 'verified', measuredAt: '2026-10-14T10:00:00.000Z', lastAttemptError: 'connect ECONNREFUSED' });
  });
  it('brique 3: a private-CA / pinned verification is carried as « via » (the badge says it)', () => {
    expect(one({ ...probed('10.0.0.5'), verifyAnchor: { kind: 'CA' } } as ReturnType<typeof probed>)).toMatchObject({ state: 'verified', via: 'privateCa', measuredAt: expect.any(String) });
    expect(one({ ...probed('10.0.0.5', { tlsChainValid: false }), verifyAnchor: { kind: 'PIN' } } as ReturnType<typeof probed>)).toMatchObject({ state: 'unverifiable', via: 'pinned' }); // measured: the pin no longer matches
  });
  it('Part B: a verification set by the cert agent is carried as « via agent »', () => {
    expect(one({ ...probed('10.0.0.5'), verifyServerName: 'nas.example.net', verifyByAgent: true } as ReturnType<typeof probed>)).toMatchObject({ state: 'verified', via: 'agent' });
  });
  it('a measure never upgrades what Traefik does not verify: skip-verify stays unverified, http stays clear', () => {
    expect(one(probed('app.example.net'), { insecureSkipVerify: true }).state).toBe('unverified');
    expect(one({ ...probed('app.example.net'), protocol: 'http' }).state).toBe('clear');
  });
});

describe('lot B — the honest kind of a clear hop (display only, the states unchanged)', () => {
  it('HTTP to a private host on the LAN → « internal »; to a public name → « exposed »; raw TCP from the Internet → « exposed »; VPN stays a tunnel', () => {
    const at = (s: TransitService, ds = domains(dom())) => servicePosture(s, ds, [master, disp]).weakest;
    expect(at(svc({ backends: [be('10.0.0.5')] }))).toMatchObject({ state: 'clear', clear: 'internal', location: 'lan' });
    expect(at(svc({ backends: [be('nas')] }))).toMatchObject({ state: 'clear', clear: 'internal' }); // a Docker container name
    expect(at(svc({ backends: [be('app.example.net')] }))).toMatchObject({ state: 'clear', clear: 'exposed' }); // a public name: not provably inside
    const tcp = at(svc({ routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled: false, serviceUrl: '10.0.0.9:5432' }] }), domains(dom({ traefikId: 'm' })));
    expect(tcp).toMatchObject({ state: 'clear', clear: 'exposed', routeType: 'TCP' });
    expect(tcp?.notes).toContain('rawTcp');
    expect(at(svc({ backends: [be('10.8.0.2', 'http', 'mesh-1')] }))).toMatchObject({ state: 'tunnel' });
    expect(at(svc({ backends: [be('10.8.0.2', 'http', 'mesh-1')] }))?.clear).toBeUndefined();
  });
  it('the head never hides an exposure: an exposed clear hop wins over an internal one of the same weakness', () => {
    const p = servicePosture(svc({ backends: [be('10.0.0.5'), be('app.example.net')] }), domains(dom()), [master, disp]);
    expect(p.entries.map((e) => e.clear)).toEqual(['internal', 'exposed']);
    expect(p.weakest).toMatchObject({ target: 'app.example.net:8443', clear: 'exposed' });
  });
});
