// SPDX-License-Identifier: AGPL-3.0-or-later
/** Vue transit TLS, lot T1 — the pure path: every case the generated config produces today (V-maintenant). */
import { describe, it, expect } from 'vitest';
import { transitPath, axisBGaps, noPublicName, type TransitDomain, type TransitInstance, type TransitService, type CertInfo } from './transitPath';
import type { Domain, Service, TraefikInstance } from '../types/models';

const master: TransitInstance = { id: 'm', name: 'master', parentId: null };
const disp: TransitInstance = { id: 'd', name: 'disp', parentId: 'm' };
const dispWaf: TransitInstance = { ...disp, wafEnabled: true, wafContainerName: 'waf-disp' };
const domain = (over: Partial<TransitDomain> = {}): TransitDomain => ({ id: 'dom', name: 'example.net', traefikId: 'd', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED', ...over });
const backend = (host: string, protocol = 'http', over: { meshNodeId?: string | null; id?: string } = {}) =>
  ({ backendId: over.id ?? `b-${host}`, port: 8080, protocol, backend: { id: over.id ?? `b-${host}`, name: host, host, meshNodeId: over.meshNodeId ?? null } });
const service = (over: Partial<TransitService> = {}): TransitService => ({ id: 's', name: 'web', routes: [{ domainId: 'dom', type: 'HTTP' }], backends: [backend('10.0.0.5')], ...over });
const files: CertInfo = { masterTlsSource: 'CD_FILES' };
const kinds = (p: { nodes: Array<{ kind: string }> }) => p.nodes.map((n) => n.kind);
const states = (p: { segments: Array<{ state: string }> }) => p.segments.map((s) => s.state);

describe('transitPath — Master terminates', () => {
  it('Internet ─🔒✔─ Master (terminates, CD files) ─🔓 internal─ Dispatcher ─🔓─ backend (http)', () => {
    const [p] = transitPath(domain(), [service()], [master, disp], files).paths;
    expect(kinds(p)).toEqual(['internet', 'master', 'dispatcher', 'backend']);
    expect(states(p)).toEqual(['verified', 'clear', 'clear']);
    expect(p.segments[1].notes).toEqual(['internalNetwork']);
    expect(p.nodes[1]).toMatchObject({ terminates: true, cert: { owner: 'CD', mode: 'DNS_WILDCARD', custody: 'CENTRAL' } });
    expect(p.nodes[2].terminates).toBe(false); // crossed
  });

  it('the Master\'s own ACME: owner TRAEFIK_ACME, key isolated on the Master; unknown source said as such', () => {
    const own = transitPath(domain(), [service()], [master, disp], { masterTlsSource: 'TRAEFIK_ACME' }).paths[0].nodes[1].cert;
    const unknown = transitPath(domain(), [service()], [master, disp], { masterTlsSource: null }).paths[0].nodes[1].cert;
    expect([own, unknown]).toEqual([{ owner: 'TRAEFIK_ACME', mode: 'DNS_WILDCARD', custody: 'ISOLATED' }, { owner: 'UNKNOWN', mode: 'DNS_WILDCARD', custody: null }]);
  });

  it('with a WAF: Master ─🔓─ WAF ─🔓─ Dispatcher, both inside the Docker network', () => {
    const [p] = transitPath(domain(), [service()], [master, dispWaf], files).paths;
    expect(kinds(p)).toEqual(['internet', 'master', 'waf', 'dispatcher', 'backend']);
    expect(states(p)).toEqual(['verified', 'clear', 'clear', 'clear']);
    expect([p.nodes[2].name, p.wafBypassed]).toEqual(['waf-disp', false]);
  });

  it('a Master serving the domain alone: Internet ─🔒✔─ Master (terminates) ─ backend', () => {
    const [p] = transitPath(domain({ traefikId: 'm' }), [service()], [master], files).paths;
    expect(kinds(p)).toEqual(['internet', 'master', 'backend']);
    expect(p.nodes[1].terminates).toBe(true);
  });
});

describe('transitPath — Dispatcher terminates (passthrough)', () => {
  it('Internet ─⇢─ Master (crossed) ─⇢─ Dispatcher (terminates, its own ACME) — the Master never sees the clear text', () => {
    const [p] = transitPath(domain({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' }), [service()], [master, disp], files).paths;
    expect(kinds(p)).toEqual(['internet', 'master', 'dispatcher', 'backend']);
    expect(states(p).slice(0, 2)).toEqual(['passthrough', 'passthrough']);
    expect([p.nodes[1].terminates, p.nodes[2].terminates]).toEqual([false, true]);
    expect(p.nodes[2].cert).toEqual({ owner: 'DISPATCHER', mode: 'DNS_WILDCARD', custody: 'ISOLATED' });
  });

  it('central custody: CD holds the key the Dispatcher serves', () => {
    const [p] = transitPath(domain({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'CENTRAL' }), [service()], [master, disp], files).paths;
    expect(p.nodes[2].cert).toEqual({ owner: 'CD', mode: 'DNS_WILDCARD', custody: 'CENTRAL' });
  });

  it('a WAF on the Dispatcher is BYPASSED in passthrough (the stream goes straight to its :443) — said, not drawn', () => {
    const [p] = transitPath(domain({ tlsTerminationActive: 'DISPATCHER' }), [service()], [master, dispWaf], files).paths;
    expect(kinds(p)).not.toContain('waf');
    expect(p.wafBypassed).toBe(true);
  });

  it('a handover in progress (wish ≠ where TLS ends now) is flagged; the path is where TLS ends NOW', () => {
    const r = transitPath(domain({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER' }), [service()], [master, disp], files);
    expect(r.handover).toBe(true);
    expect(r.paths[0].nodes[1].terminates).toBe(true); // still the Master
  });
});

describe('transitPath — the last hop (edge → backend)', () => {
  const last = (svc: TransitService) => transitPath(domain(), [svc], [master, disp], files).paths[0].segments.slice(-1)[0];

  it('http: 🔓 clear', () => expect(last(service())).toEqual({ state: 'clear', notes: [] }));
  it('https without the flag: 🔒✔ verified (Traefik\'s default) — on a public name', () => {
    expect(last(service({ backends: [backend('nas.example.net', 'https')] }))).toEqual({ state: 'verified', notes: [] });
  });
  it('https without the flag on an IP: 🔒❓ unverifiable — verified against the system roots, no public chain names an IP: likely fails (axis B)', () => {
    expect(last(service({ backends: [backend('10.0.0.5', 'https')] }))).toEqual({ state: 'unverifiable', notes: [] });
    expect(last(service({ backends: [backend('fd00::5', 'https')] })).state).toBe('unverifiable');
  });
  it('brique 3: strict bridging — an anchor verifies an IP backend (private CA / pinned); a server name replaces the host', () => {
    expect(last(service({ backends: [{ ...backend('10.0.0.5', 'https'), verifyAnchor: { kind: 'CA' } }] }))).toEqual({ state: 'verified', notes: ['privateCa'] });
    expect(last(service({ backends: [{ ...backend('10.0.0.5', 'https'), verifyAnchor: { kind: 'PIN' } }] }))).toEqual({ state: 'verified', notes: ['pinned'] });
    expect(last(service({ backends: [{ ...backend('10.0.0.5', 'https'), verifyServerName: 'app.example.net' }] }))).toEqual({ state: 'verified', notes: ['serverName'] });
    expect(last(service({ backends: [{ ...backend('10.0.0.5', 'https'), verifyServerName: 'app.example.net', verifyByAgent: true }] }))).toEqual({ state: 'verified', notes: ['serverName', 'byAgent'] }); // Part B: set by the agent
    expect(last(service({ backends: [{ ...backend('app.example.net', 'https'), verifyServerName: 'nas.lan' }] })).state).toBe('unverifiable'); // the NAME verified decides
    expect(last(service({ insecureSkipVerify: true, backends: [{ ...backend('10.0.0.5', 'https'), verifyAnchor: { kind: 'CA' } }] })).state).toBe('unverified'); // skip assumed wins
  });
  it('Track 1 lot 4: a host no public chain can name is 🔒❓, never 🔒✔ — single label, Docker name, private suffix', () => {
    for (const host of ['nas', 'proxmox', 'app-backend', 'nas.lan', 'printer.local', 'pve.home.arpa', 'db.internal', 'svc.corp', 'nas.lan.']) {
      expect(last(service({ backends: [backend(host, 'https')] })).state).toBe('unverifiable');
    }
    // a public name stays « verified » (against the public roots, deduced from the config)
    for (const host of ['nas.example.net', 'api.example.fr', 'lan.example.com', 'local-shop.fr']) {
      expect(last(service({ backends: [backend(host, 'https')] })).state).toBe('verified');
    }
    expect(noPublicName('10.0.0.5')).toBe(true);
    expect(noPublicName('backend.example.org')).toBe(false);
  });
  it('🔒❓ stays distinct from 🔒⚠: the flag wins (it is what Traefik does: no verification at all)', () => {
    expect(last(service({ insecureSkipVerify: true, backends: [backend('10.0.0.5', 'https')] })).state).toBe('unverified');
  });
  it('https + insecureSkipVerify: 🔒⚠ encrypted, NOT verified (the axis B hole)', () => {
    expect(last(service({ insecureSkipVerify: true, backends: [backend('10.0.0.5', 'https')] }))).toEqual({ state: 'unverified', notes: [] });
  });
  it('remote backend (VPN): http → 🛡 tunnel; https keeps its own state, over the tunnel', () => {
    expect(last(service({ backends: [backend('100.64.0.2', 'http', { meshNodeId: 'n1' })] }))).toEqual({ state: 'tunnel', notes: [] });
    expect(last(service({ insecureSkipVerify: true, backends: [backend('100.64.0.2', 'https', { meshNodeId: 'n1' })] }))).toEqual({ state: 'unverified', notes: ['viaTunnel'] });
  });
  it('the backend node: where it lives, and its cert agent (Pro) when the edition reports one', () => {
    const svc = service({ backends: [backend('nas.example.net', 'https', { id: 'b1' }), backend('100.64.0.2', 'http', { id: 'b2', meshNodeId: 'n1' })] });
    const paths = transitPath(domain(), [svc], [master, disp], { masterTlsSource: 'CD_FILES', agentBackendIds: new Set(['b1']) }).paths;
    expect(paths.map((p) => p.nodes.slice(-1)[0].endpoint)).toEqual([{ location: 'lan', agent: true }, { location: 'vpn', agent: false }]);
    expect(transitPath(domain(), [svc], [master, disp], files).paths[0].nodes.slice(-1)[0].endpoint?.agent).toBe(false); // core: no agent info
  });
  it('one path per backend of a load-balanced service, the edge part shared', () => {
    const paths = transitPath(domain(), [service({ backends: [backend('10.0.0.5'), backend('10.0.0.6', 'https')] })], [master, disp], files).paths;
    expect(paths.map((p) => [p.nodes.slice(-1)[0].name, states(p).slice(-1)[0]])).toEqual([['10.0.0.5:8080', 'clear'], ['10.0.0.6:8080', 'unverifiable']]);
  });
});

describe('transitPath — TCP, UDP and the edges of the model', () => {
  // TCP is served by the instance that PUBLISHES its ports (a Master, or a Dispatcher without a parent).
  const masterTcp: TransitInstance = { ...master, entryPoints: [{ routingMode: 'HTTP' }, { routingMode: 'TCP_PASSTHROUGH' }] };
  const tcp = (tlsEnabled: boolean, serviceUrl: string) => service({ routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled, serviceUrl }] });
  it('TCP with TLS on a published instance: HostSNI passthrough end to end — the BACKEND terminates with its own certificate', () => {
    const [p] = transitPath(domain({ traefikId: 'm' }), [tcp(true, 'db.lan:5432')], [masterTcp], files).paths;
    expect([p.routeType, kinds(p), states(p)]).toEqual(['TCP', ['internet', 'master', 'backend'], ['passthrough', 'passthrough']]);
    expect([p.nodes[1].terminates, p.nodes[2].terminates, p.segments[1].notes]).toEqual([false, true, ['backendTerminates']]);
  });
  it('TCP without TLS: raw TCP, clear as far as CD can tell', () => {
    const [p] = transitPath(domain({ traefikId: 'm' }), [tcp(false, 'mqtt.lan:1883')], [masterTcp], files).paths;
    expect(p.segments.map((s) => [s.state, s.notes])).toEqual([['clear', ['rawTcp']], ['clear', ['rawTcp']]]);
  });
  it('TCP on an internal Dispatcher: NOT reachable from the Internet (it publishes no port, the Master relays no TCP) — said, not drawn', () => {
    const [p] = transitPath(domain(), [tcp(true, 'db.lan:5432')], [master, disp], files).paths;
    expect([p.unsupported, p.nodes]).toEqual(['tcpNotExposed', []]);
  });
  it('TCP on an instance without a TCP_PASSTHROUGH entry point: the generator emits no router — said; entry points unknown: not judged', () => {
    const noTcp: TransitInstance = { ...master, entryPoints: [{ routingMode: 'HTTP' }, { routingMode: 'HTTPS' }] };
    expect(transitPath(domain({ traefikId: 'm' }), [tcp(true, 'db.lan:5432')], [noTcp], files).paths[0].unsupported).toBe('tcpNoEntryPoint');
    expect(transitPath(domain({ traefikId: 'm' }), [tcp(true, 'db.lan:5432')], [master], files).paths[0].unsupported).toBeUndefined();
  });
  it('UDP: no TLS model — listed, not drawn; a service without backend: the edge part only, flagged', () => {
    const r = transitPath(domain(), [service({ id: 'u', routes: [{ domainId: 'dom', type: 'UDP' }] }), service({ id: 'n', backends: [] })], [master, disp], files);
    expect(r.paths.map((p) => [p.serviceId, p.unsupported, p.nodes.length])).toEqual([['u', 'UDP', 0], ['n', 'noBackend', 3]]);
  });
  it('only the services routed on THIS domain; no instance → nothing, with the reason', () => {
    expect(transitPath(domain(), [service({ routes: [{ domainId: 'other' }] })], [master, disp], files).paths).toEqual([]);
    expect(transitPath(domain({ traefikId: null }), [service()], [master, disp], files)).toEqual({ handover: false, paths: [], reason: 'noInstance' });
  });
});

describe('transitPath — fed by the app\'s models', () => {
  it('Domain, Service[] and TraefikInstance[] pass as they are (type-checked: no mapping layer for T2)', () => {
    const fit = (d: Domain, s: Service[], i: TraefikInstance[]) => transitPath(d, s, i, files);
    expect(fit(domain() as Domain, [], [master, disp] as TraefikInstance[]).paths).toEqual([]);
  });
});

describe('axisBGaps — what the view highlights (the axis B hole)', () => {
  it('🔒⚠, 🔒❓ and every 🔓 after a node ended TLS; nothing before termination, nothing verified', () => {
    const [masterEnds] = transitPath(domain(), [service()], [master, disp], files).paths; // ✔ 🔓 🔓
    expect(axisBGaps(masterEnds)).toEqual([1, 2]);
    const [passthroughVerified] = transitPath(domain({ tlsTerminationActive: 'DISPATCHER' }), [service({ backends: [backend('nas.example.net', 'https')] })], [master, disp], files).paths; // ⇢ ⇢ ✔
    expect(axisBGaps(passthroughVerified)).toEqual([]);
    const [unverified] = transitPath(domain({ tlsTerminationActive: 'DISPATCHER' }), [service({ insecureSkipVerify: true, backends: [backend('nas.example.net', 'https')] })], [master, disp], files).paths;
    expect(axisBGaps(unverified)).toEqual([2]);
    const [ip] = transitPath(domain({ tlsTerminationActive: 'DISPATCHER' }), [service({ backends: [backend('10.0.0.5', 'https')] })], [master, disp], files).paths;
    expect(axisBGaps(ip)).toEqual([2]);
  });
  it('raw TCP is clear but no TLS was ever ended: not an axis B gap; a VPN tunnel is not one either', () => {
    const masterTcp: TransitInstance = { ...master, entryPoints: [{ routingMode: 'TCP_PASSTHROUGH' }] };
    const [raw] = transitPath(domain({ traefikId: 'm' }), [service({ routes: [{ domainId: 'dom', type: 'TCP', tlsEnabled: false, serviceUrl: 'x:1' }] })], [masterTcp], files).paths;
    expect(axisBGaps(raw)).toEqual([]);
    const [vpn] = transitPath(domain({ tlsTerminationActive: 'DISPATCHER' }), [service({ backends: [backend('100.64.0.2', 'http', { meshNodeId: 'n' })] })], [master, disp], files).paths;
    expect(axisBGaps(vpn)).toEqual([]);
  });
});
