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
