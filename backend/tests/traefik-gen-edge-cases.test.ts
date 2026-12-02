// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * G3 — edge cases of the dynamic config generation, pinned on the produced
 * YAML structure (all inactive in the current prod config):
 *  5  middleware presets referenced by a route are EMITTED; unknown → dropped + warning
 *  6  dotted wildcard `*.api` → anchored HostRegexp; plain `*` unchanged
 *  7  TCP: SNI without TLS → HostSNI(`*`); no TCP entrypoint → route skipped (no websecure
 *     fallback); UDP: one route per UDP entrypoint, extra routes skipped
 * 10  certResolver: only letsencrypt is copied; other → tls without resolver + warning
 * 13  a-b.com and a.b.com get distinct router slugs (master routing + www redirect)
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { domainSlug } from '../src/services/traefik/naming.js';

type Routers = Record<string, { rule?: string; entryPoints: string[]; middlewares?: string[]; tls?: Record<string, unknown>; service: string }>;
type Out = { http: { routers: Routers; middlewares: Record<string, unknown> }; tcp?: { routers: Routers; services: Record<string, unknown> }; udp?: { routers: Routers } };

const svc = { lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, backends: [{ port: 80, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }] };
const route = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0, stripPrefix: false,
  passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null, service: svc, ...over,
});
const EPS = [
  { name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' },
  { name: 'ssh', port: 2222, transport: 'TCP', routingMode: 'TCP_PASSTHROUGH' }, { name: 'dns', port: 53, transport: 'UDP', routingMode: 'UDP_PASSTHROUGH' }, { name: 'ntp', port: 123, transport: 'UDP', routingMode: 'UDP_PASSTHROUGH' },
];
const domain = (name: string, routes: unknown[], over: Record<string, unknown> = {}) => ({ name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes, ...over });
const gen = (domains: unknown[], ctx: Record<string, unknown> = {}, entryPoints: unknown[] = EPS): Out =>
  generateDynamicConfig({ role: 'DISPATCHER', parentId: null, children: [], entryPoints, domains } as never, { globalSettings: null, ...ctx } as never) as Out;

let warn: ReturnType<typeof jest.spyOn>;
beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); });
const warnings = () => warn.mock.calls.map(c => String(c[0]));

describe('5. middleware presets', () => {
  const presets = { 'rate-limit-10': { rateLimit: { average: 10, burst: 20, period: '1s' } }, 'secure-headers': { headers: { frameDeny: true } } };
  it('a referenced preset is emitted in http.middlewares and kept on the router', () => {
    const out = gen([domain('example.test', [route('aaaaaaaa-1', 'api', { middlewares: ['rate-limit-10', 'secure-headers'] })])], { middlewarePresets: presets });
    expect(out.http.routers['router-api-aaaaaaaa'].middlewares).toEqual(['rate-limit-10', 'secure-headers']);
    expect(out.http.middlewares['rate-limit-10']).toEqual(presets['rate-limit-10']);
    expect(out.http.middlewares['secure-headers']).toEqual(presets['secure-headers']);
    warn.mockRestore();
  });
  it('an unknown preset is dropped with a warning; the router stays valid', () => {
    const out = gen([domain('example.test', [route('bbbbbbbb-2', 'app', { middlewares: ['ghost', 'rate-limit-10'] })])], { middlewarePresets: presets });
    expect(out.http.routers['router-app-bbbbbbbb'].middlewares).toEqual(['rate-limit-10']);
    expect(out.http.middlewares).not.toHaveProperty('ghost');
    expect(warnings().some(w => w.includes('unknown middleware preset "ghost"'))).toBe(true);
    warn.mockRestore();
  });
});

describe('6. wildcards', () => {
  it('`*.api` → anchored HostRegexp on one label under api.<domain>; plain `*` unchanged', () => {
    const out = gen([domain('example.test', [route('cccccccc-3', 'dotted', { subdomain: '*.api' }), route('dddddddd-4', 'plain', { subdomain: '*' })])]);
    const dotted = out.http.routers['router-dotted-cccccccc'].rule!;
    expect(dotted).toBe('HostRegexp(`^[a-z0-9-]+[.]api[.]example[.]test$`)');
    const re = new RegExp(/HostRegexp\(`([^`]+)`\)/.exec(dotted)![1]);
    expect(re.test('v1.api.example.test')).toBe(true);
    expect(re.test('api.example.test')).toBe(false);
    expect(re.test('x.y.api.example.test')).toBe(false);
    expect(out.http.routers['router-plain-dddddddd'].rule).toBe('HostRegexp(`^[a-z0-9.-]+[.]example[.]test$`)');
    warn.mockRestore();
  });
});

describe('7. TCP / UDP', () => {
  const tcp = (id: string, name: string, tls: boolean) => route(id, name, { type: 'TCP', serviceUrl: '10.0.0.2:22', tlsEnabled: tls });
  const udp = (id: string, name: string) => route(id, name, { type: 'UDP', serviceUrl: '10.0.0.53:53' });
  it('TCP with TLS → HostSNI(host) + passthrough on the TCP entrypoint; without TLS → HostSNI(`*`) + warning', () => {
    const out = gen([domain('example.test', [tcp('eeeeeeee-5', 'ssh', true), tcp('ffffffff-6', 'plain', false)])]);
    expect(out.tcp!.routers['router-ssh-eeeeeeee']).toEqual({ rule: 'HostSNI(`ssh.example.test`)', service: 'service-ssh-eeeeeeee', entryPoints: ['ssh'], tls: { passthrough: true } });
    expect(out.tcp!.routers['router-plain-ffffffff']).toEqual({ rule: 'HostSNI(`*`)', service: 'service-plain-ffffffff', entryPoints: ['ssh'] });
    expect(warnings().some(w => w.includes('using HostSNI(`*`)'))).toBe(true);
    warn.mockRestore();
  });
  it('no TCP_PASSTHROUGH entrypoint → TCP route skipped, never bound to websecure', () => {
    const out = gen([domain('example.test', [tcp('99999999-7', 'ssh', true)])], {}, EPS.slice(0, 2));
    expect(out.tcp?.routers?.['router-ssh-99999999']).toBeUndefined();
    expect(JSON.stringify(out)).not.toContain('"entryPoints":["websecure"],"tls":{"passthrough"');
    expect(warnings().some(w => w.includes('no TCP_PASSTHROUGH entrypoint'))).toBe(true);
    warn.mockRestore();
  });
  it('UDP: one route per UDP entrypoint in order; a third route is skipped with a warning', () => {
    const out = gen([domain('example.test', [udp('11111111-8', 'dns'), udp('22222222-9', 'ntp'), udp('33333333-0', 'extra')])]);
    expect(out.udp!.routers['router-dns-11111111'].entryPoints).toEqual(['dns']);
    expect(out.udp!.routers['router-ntp-22222222'].entryPoints).toEqual(['ntp']);
    expect(out.udp!.routers['router-extra-33333333']).toBeUndefined();
    expect(warnings().some(w => w.includes('no free UDP entrypoint'))).toBe(true);
    warn.mockRestore();
  });
});

describe('10. certResolver', () => {
  it('letsencrypt (or null) → resolver copied; anything else → tls without resolver + warning', () => {
    const out = gen([domain('example.test', [route('44444444-1', 'le'), route('55555555-2', 'nul', { certResolver: null }), route('66666666-3', 'odd', { certResolver: 'self-signed' })])]);
    expect(out.http.routers['router-le-44444444'].tls).toEqual({ certResolver: 'letsencrypt' });
    expect(out.http.routers['router-nul-55555555'].tls).toEqual({ certResolver: 'letsencrypt' });
    expect(out.http.routers['router-odd-66666666'].tls).toEqual({});
    expect(warnings().some(w => w.includes('unknown certResolver "self-signed"'))).toBe(true);
    warn.mockRestore();
  });
});

describe('13. domain slug collisions', () => {
  it('a-b.com and a.b.com map to distinct slugs, deterministically', () => {
    expect(domainSlug('a-b.com')).toBe('a--b-com');
    expect(domainSlug('a.b.com')).toBe('a-b-com');
    expect(domainSlug('example.test')).toBe('example-test'); // unchanged for dash-less names
  });
  it('master routing keeps both domains\' routers; www redirect names follow', () => {
    const child = (d: unknown) => ({ name: 'c', containerName: 'traefik-c', wafEnabled: false, wafContainerName: null, wafPort: 8080, entryPoints: [{ routingMode: 'HTTP', port: 80 }], domains: [d] });
    const master = { role: 'MASTER', parentId: null, entryPoints: EPS.slice(0, 2), domains: [], children: [
      child(domain('a-b.com', [route('77777777-4', 'site', { subdomain: '@' })], { wwwRedirect: 'APEX_TO_WWW' })),
      child(domain('a.b.com', [route('88888888-5', 'site', { subdomain: '@' })], { wwwRedirect: 'APEX_TO_WWW' })),
    ] };
    const out = generateDynamicConfig(master as never, { globalSettings: null }) as Out;
    expect(out.http.routers['router-a--b-com-root'].rule).toBe('Host(`a-b.com`)');
    expect(out.http.routers['router-a-b-com-root'].rule).toBe('Host(`a.b.com`)');
    expect(out.http.routers['redirect-www-a--b-com-https']).toBeDefined();
    expect(out.http.routers['redirect-www-a-b-com-https']).toBeDefined();
    expect(out.http.middlewares['redirect-www-a--b-com']).toBeDefined();
    warn.mockRestore();
  });
});
