// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lan-only L4 fix — a TCP route with TLS (SNI passthrough to the backend, TCP_PASSTHROUGH entry point) of a LAN-only
 * (localZone) domain was reachable from anywhere: `lan-only` is an HTTP middleware. It now carries the TCP twin
 * `lan-only-tcp`, with the SAME ranges as the HTTP one (one source: lanOnly.ts), pinned on the generated config:
 *  - LAN-only domain → `lan-only-tcp` on its TLS TCP routers, emitted once; ranges === the HTTP lan-only's;
 *  - public domain, `disableLanOnly`, no policy → nothing; a raw TCP route (no TLS, HostSNI(*)) → unchanged;
 *  - nothing else in the generated config moves (the same config with the twin removed is the pre-fix output).
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { LAN_ONLY_MIDDLEWARE, LAN_ONLY_TCP_MIDDLEWARE, DEFAULT_LAN_RANGES, lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';

type TcpRouter = { rule: string; entryPoints: string[]; middlewares?: string[]; tls?: { passthrough: boolean } };
type Out = { http?: { middlewares?: Record<string, unknown> }; tcp?: { routers: Record<string, TcpRouter>; middlewares?: Record<string, unknown> } };

const EPS = [
  { name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' },
  { name: 'tcp-pass', port: 8443, transport: 'TCP', routingMode: 'TCP_PASSTHROUGH' },
];
const RANGES = ['10.0.60.0/24', '100.64.0.0/10'];
const policy = (zones: string[], lanRanges: string[] | null = RANGES) => lanOnlyPolicy({ lanRanges }, new Set(zones));
const svc = () => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null,
  lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false,
  backends: [{ port: 8443, protocol: 'https', weight: null, backend: { host: '10.0.0.5' } }],
});
const route = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0,
  stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null,
  service: svc(), ...over,
});
const tcp = (id: string, name: string, tlsEnabled = true) => route(id, name, { type: 'TCP', serviceUrl: 'tcp://10.0.0.5:8443', tlsEnabled });
const domain = (name: string, routes: unknown[], over: Record<string, unknown> = {}) => ({
  name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes, ...over,
});
/** A standalone emitter (publishes its ports): where a TCP route is reachable — and was not filtered. */
const standalone = (domains: unknown[]) => ({ role: 'DISPATCHER', parentId: null, children: [], entryPoints: EPS, domains });
const gen = (instance: unknown, lanOnly?: ReturnType<typeof policy>): Out => generateDynamicConfig(instance as never, { globalSettings: null, lanOnly }) as Out;
const R_NAS = 'router-nas-aaaaaaaa';

describe('lan-only L4 — TCP passthrough routes of a LAN-only domain', () => {
  it('LAN-only domain → its TLS TCP router carries lan-only-tcp; the TCP middleware has EXACTLY the HTTP lan-only ranges', () => {
    const out = gen(standalone([domain('lab.example.fr', [route('cccccccc-1', 'app'), tcp('aaaaaaaa-1', 'nas')])]), policy(['lab.example.fr']));
    expect(out.tcp!.routers[R_NAS]).toMatchObject({ rule: 'HostSNI(`nas.lab.example.fr`)', entryPoints: ['tcp-pass'], tls: { passthrough: true }, middlewares: [LAN_ONLY_TCP_MIDDLEWARE] });
    expect(out.tcp!.middlewares).toEqual({ [LAN_ONLY_TCP_MIDDLEWARE]: { ipAllowList: { sourceRange: RANGES } } });
    expect(out.tcp!.middlewares![LAN_ONLY_TCP_MIDDLEWARE]).toEqual(out.http!.middlewares![LAN_ONLY_MIDDLEWARE]); // one source
  });

  it('empty lanRanges → the same defaults as the HTTP lan-only', () => {
    const out = gen(standalone([domain('lab.example.fr', [tcp('aaaaaaaa-1', 'nas')])]), policy(['lab.example.fr'], []));
    expect(out.tcp!.middlewares![LAN_ONLY_TCP_MIDDLEWARE]).toEqual({ ipAllowList: { sourceRange: [...DEFAULT_LAN_RANGES] } });
  });

  it('two TLS TCP routes → the middleware emitted once, both routers carry it', () => {
    const out = gen(standalone([domain('lab.example.fr', [tcp('aaaaaaaa-1', 'nas'), tcp('bbbbbbbb-2', 'git')])]), policy(['lab.example.fr']));
    expect(Object.keys(out.tcp!.middlewares!)).toEqual([LAN_ONLY_TCP_MIDDLEWARE]);
    expect(out.tcp!.routers['router-git-bbbbbbbb'].middlewares).toEqual([LAN_ONLY_TCP_MIDDLEWARE]);
  });

  it.each([
    ['a public domain (no zone)', policy(['other.example.fr']), {}],
    ['disableLanOnly', policy(['lab.example.fr']), { disableLanOnly: true }],
    ['no policy in the context', undefined, {}],
  ])('%s → no TCP middleware', (_label, p, over) => {
    const out = gen(standalone([domain('lab.example.fr', [tcp('aaaaaaaa-1', 'nas')], over)]), p);
    expect(out.tcp!.routers[R_NAS].middlewares).toBeUndefined();
    expect(out.tcp!.middlewares).toBeUndefined();
  });

  it('a raw TCP route (no TLS, HostSNI(*)) is left as it was', () => {
    const out = gen(standalone([domain('lab.example.fr', [tcp('aaaaaaaa-1', 'nas', false)])]), policy(['lab.example.fr']));
    expect(out.tcp!.routers[R_NAS]).toEqual({ rule: 'HostSNI(`*`)', service: 'service-nas-aaaaaaaa', entryPoints: ['tcp-pass'] });
    expect(out.tcp!.middlewares).toBeUndefined();
  });

  it('nothing else moves: the fixed config minus the TCP twin equals the config of a domain without lan-only', () => {
    const inst = (over: Record<string, unknown>) => standalone([domain('lab.example.fr', [route('cccccccc-1', 'app'), tcp('aaaaaaaa-1', 'nas')], over)]);
    const fixed = gen(inst({}), policy(['lab.example.fr'])) as Record<string, unknown> & Out;
    delete fixed.tcp!.middlewares; delete fixed.tcp!.routers[R_NAS].middlewares;
    // the HTTP side keeps its own lan-only (unchanged by this fix): compare the TCP and UDP sections only
    const plain = gen(inst({ disableLanOnly: true }), policy(['lab.example.fr'])) as Record<string, unknown>;
    expect(JSON.stringify([fixed.tcp, fixed.udp])).toBe(JSON.stringify([plain.tcp, plain.udp]));
  });
});
