// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S3 — automatic LAN-only ipAllowList on localZone domains, pinned on YAML.
 *
 *  - Master: the root + wildcard content routers of a split-DNS (localZone) domain get the
 *    shared `lan-only` middleware (sourceRange = lanRanges); http→https redirects untouched.
 *  - Standalone emitter: the content router gets `lan-only` appended after its own middlewares.
 *  - Public domain (no zone) → nothing; `disableLanOnly` → nothing; empty lanRanges → defaults.
 *  - No policy in the context (tests / previews without zones) → nothing changes.
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { DEFAULT_LAN_RANGES, LAN_ONLY_MIDDLEWARE, lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';

type Router = { rule: string; entryPoints: string[]; middlewares?: string[]; service: string };
type Http = { routers: Record<string, Router>; middlewares: Record<string, unknown> };

const EPS = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }];
const RANGES = ['10.0.60.0/24', '100.64.0.0/10'];
const policy = (zones: string[], lanRanges: string[] | null = RANGES) => lanOnlyPolicy({ lanRanges }, new Set(zones));

const svc = () => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null,
  lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false,
  backends: [{ port: 8080, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }],
});
const route = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0,
  stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null,
  service: svc(), ...over,
});
const domain = (name: string, routes: unknown[], over: Record<string, unknown> = {}) => ({
  name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes, ...over,
});
const master = (domains: unknown[]) => ({
  role: 'MASTER', parentId: null, entryPoints: EPS, domains: [],
  children: [{ name: 'lab', containerName: 'traefik-lab', wafEnabled: false, wafContainerName: null, wafPort: 8080, domains, entryPoints: [{ routingMode: 'HTTP', port: 80 }] }],
});
const standalone = (domains: unknown[]) => ({ role: 'DISPATCHER', parentId: null, children: [], entryPoints: EPS, domains });
const gen = (instance: unknown, lanOnly?: ReturnType<typeof policy>): Http =>
  (generateDynamicConfig(instance as never, { globalSettings: null, lanOnly }) as { http: Http }).http;

/** Master content routers also brand 5xx (errorPagesConfig.ts) — appended AFTER lan-only, never before it. */
const ERR = 'cd-errors';

describe('S3 — lan-only on the Master', () => {
  it('localZone domain → root + wildcard routers carry lan-only; shared middleware emitted once with the configured ranges', () => {
    const http = gen(master([domain('lab.example.fr', [route('aaaaaaaa-1', 'app')])]), policy(['LAB.example.fr']));
    expect(http.routers['router-lab-example-fr-root'].middlewares).toEqual([LAN_ONLY_MIDDLEWARE, ERR]);
    expect(http.routers['router-lab-example-fr-wildcard'].middlewares).toEqual([LAN_ONLY_MIDDLEWARE, ERR]);
    expect(http.middlewares[LAN_ONLY_MIDDLEWARE]).toEqual({ ipAllowList: { sourceRange: RANGES } });
    // redirects leak nothing: untouched
    expect(http.routers['redirect-lab-example-fr-root'].middlewares).toEqual(['redirect-to-https']);
    expect(http.routers['redirect-lab-example-fr-wildcard'].middlewares).toEqual(['redirect-to-https']);
  });

  it('public domain (no Technitium zone) → no lan-only anywhere, middleware not emitted', () => {
    const http = gen(master([domain('public.example.fr', [route('bbbbbbbb-2', 'www')])]), policy(['lab.example.fr']));
    expect(http.routers['router-public-example-fr-root'].middlewares).toEqual([ERR]);
    expect(http.routers['router-public-example-fr-wildcard'].middlewares).toEqual([ERR]);
    expect(http.middlewares[LAN_ONLY_MIDDLEWARE]).toBeUndefined();
  });

  it('disableLanOnly opt-out → routers identical to a public domain', () => {
    const http = gen(master([domain('lab.example.fr', [route('cccccccc-3', 'app')], { disableLanOnly: true })]), policy(['lab.example.fr']));
    expect(http.routers['router-lab-example-fr-root'].middlewares).toEqual([ERR]);
    expect(http.routers['router-lab-example-fr-wildcard'].middlewares).toEqual([ERR]);
    expect(http.middlewares[LAN_ONLY_MIDDLEWARE]).toBeUndefined();
  });

  it('mixed: only the localZone child domain is restricted', () => {
    const http = gen(master([domain('lab.example.fr', [route('dddddddd-4', 'a')]), domain('site.example.fr', [route('eeeeeeee-5', 'b')])]), policy(['lab.example.fr']));
    expect(http.routers['router-lab-example-fr-root'].middlewares).toEqual([LAN_ONLY_MIDDLEWARE, ERR]);
    expect(http.routers['router-site-example-fr-root'].middlewares).toEqual([ERR]);
  });
});

describe('S3 — lan-only on a standalone emitter', () => {
  it('content router of a localZone domain: lan-only appended after the route middlewares', () => {
    const http = gen(standalone([domain('lab.example.fr', [route('ffffffff-6', 'app', { ipWhitelist: ['10.0.60.5/32'] })])]), policy(['lab.example.fr']));
    expect(http.routers['router-app-ffffffff'].middlewares).toEqual(['ipwhitelist-router-app-ffffffff', LAN_ONLY_MIDDLEWARE]);
    expect(http.middlewares[LAN_ONLY_MIDDLEWARE]).toEqual({ ipAllowList: { sourceRange: RANGES } });
    // redirect router untouched
    expect(http.routers['redirect-router-app-ffffffff'].middlewares).toEqual(['redirect-to-https']);
  });

  it('public domain / opt-out / no policy → content router without lan-only', () => {
    const pub = gen(standalone([domain('site.example.fr', [route('11111111-7', 'w')])]), policy(['lab.example.fr']));
    expect(pub.routers['router-w-11111111'].middlewares).toBeUndefined();
    const opt = gen(standalone([domain('lab.example.fr', [route('22222222-8', 'x')], { disableLanOnly: true })]), policy(['lab.example.fr']));
    expect(opt.routers['router-x-22222222'].middlewares).toBeUndefined();
    const none = gen(standalone([domain('lab.example.fr', [route('33333333-9', 'y')])]));
    expect(none.routers['router-y-33333333'].middlewares).toBeUndefined();
    expect(none.middlewares[LAN_ONLY_MIDDLEWARE]).toBeUndefined();
  });
});

describe('S3 — policy', () => {
  it('empty/null lanRanges fall back to RFC1918 + Netbird; blank entries dropped', () => {
    expect(policy(['z'], null).ranges).toEqual([...DEFAULT_LAN_RANGES]);
    expect(policy(['z'], []).ranges).toEqual([...DEFAULT_LAN_RANGES]);
    expect(lanOnlyPolicy(null, new Set()).ranges).toEqual([...DEFAULT_LAN_RANGES]);
    expect(policy(['z'], [' 10.0.0.0/8 ', '']).ranges).toEqual([' 10.0.0.0/8 ']);
    expect(DEFAULT_LAN_RANGES).toEqual(['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10']);
  });
});
