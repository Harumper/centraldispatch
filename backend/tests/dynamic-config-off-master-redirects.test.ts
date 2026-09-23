/**
 * G2a — two ACTIVE routing bugs off master, pinned on generated YAML.
 *
 *  Bug 8 (forceHttps): only master routing emitted the http→https redirect
 *  router, so http://<domain> answered 404 on a standalone dispatcher / a
 *  master's own domain. Now generateHttpRoute emits `redirect-<router>` on the
 *  HTTP entrypoints (ACME challenge excluded, opt-out with forceHttps=false).
 *
 *  Bug 3 (www redirect): fixed priority 10 vs the content route's rule-length
 *  priority (≥ 19) — the redirect never fired off master. Now an explicit
 *  WWW_REDIRECT_PRIORITY (10000) beats any rule, both directions; master
 *  routing (1 / −10) unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { WWW_REDIRECT_PRIORITY } from '../src/services/traefik/wwwRedirectGenerator.js';

type Router = { rule: string; entryPoints: string[]; priority?: number; middlewares?: string[]; tls?: unknown; service: string };
type Http = { routers: Record<string, Router>; middlewares: Record<string, unknown> };

const svc = () => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: true, lbHealthPath: null,
  lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false,
  backends: [{ port: 8080, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }],
});
const route = (id: string, name: string, subdomain: string, over: Record<string, unknown> = {}) => ({
  id, name, type: 'HTTP', subdomain, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0,
  stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null,
  service: svc(), ...over,
});
const EPS = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }];

function gen(instance: Record<string, unknown>): Http {
  return (generateDynamicConfig(instance as never, { globalSettings: null }) as { http: Http }).http;
}
const standalone = (domains: unknown[]) => ({ role: 'DISPATCHER', parentId: null, children: [], entryPoints: EPS, domains });
const domain = (name: string, routes: unknown[], over: Record<string, unknown> = {}) => ({
  name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes, ...over,
});

describe('bug 8 — http→https redirect off master', () => {
  it('standalone dispatcher, forceHttps (default) → redirect router on web, same rule + ACME exclusion', () => {
    const http = gen(standalone([domain('lab.example.test', [route('aaaaaaaa-1', 'app', 'app')])]));
    const content = http.routers['router-app-aaaaaaaa'];
    const redirect = http.routers['redirect-router-app-aaaaaaaa'];
    expect(content).toMatchObject({ rule: 'Host(`app.lab.example.test`)', entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt' } });
    expect(redirect).toEqual({
      rule: 'Host(`app.lab.example.test`) && !PathPrefix(`/.well-known/acme-challenge/`)',
      service: 'service-app-aaaaaaaa', entryPoints: ['web'], middlewares: ['redirect-to-https'], priority: 0,
    });
    expect(http.middlewares['redirect-to-https']).toBeDefined();
  });

  it('forceHttps=false → no redirect router (opt-out respected)', () => {
    const http = gen(standalone([domain('lab.example.test', [route('bbbbbbbb-2', 'plain', 'plain')], { forceHttps: false })]));
    expect(http.routers['router-plain-bbbbbbbb']).toBeDefined();
    expect(http.routers['redirect-router-plain-bbbbbbbb']).toBeUndefined();
  });

  it('mkcert domain → redirect without the ACME exclusion; path prefix carried; tlsEnabled=false → no redirect', () => {
    const http = gen(standalone([
      domain('home.lan', [route('cccccccc-3', 'nas', 'nas', { pathPrefix: '/ui' })], { certificateType: 'MKCERT', localCertificate: { certPath: '/app/certs/home.lan/cert.pem', keyPath: '/app/certs/home.lan/key.pem' } }),
      domain('lab.example.test', [route('dddddddd-4', 'insecure', 'insecure', { tlsEnabled: false })]),
    ]));
    expect(http.routers['redirect-router-nas-cccccccc'].rule).toBe('Host(`nas.home.lan`) && PathPrefix(`/ui`)');
    expect(http.routers['router-insecure-dddddddd'].entryPoints).toEqual(['web']);
    expect(http.routers['redirect-router-insecure-dddddddd']).toBeUndefined();
  });

  it('internal dispatcher (behind a master) → still no redirect (master terminates TLS)', () => {
    const http = gen({ role: 'DISPATCHER', parentId: 'master', children: [], entryPoints: EPS, domains: [domain('lab.example.test', [route('eeeeeeee-5', 'app', 'app')])] });
    expect(http.routers['router-app-eeeeeeee'].entryPoints).toEqual(['web']);
    expect(http.routers['redirect-router-app-eeeeeeee']).toBeUndefined();
  });
});

describe('bug 3 — www redirect priority off master', () => {
  it.each([
    ['APEX_TO_WWW', 'Host(`example.test`)', '@'],
    ['WWW_TO_APEX', 'Host(`www.example.test`)', 'www'],
  ])('%s: the redirect routers outrank the competing content route on the same host', (dir, sourceRule, competing) => {
    const http = gen(standalone([domain('example.test', [route('ffffffff-6', 'site', competing)], { wwwRedirect: dir })]));
    const https = http.routers['redirect-www-example-test-https'];
    const httpR = http.routers['redirect-www-example-test-http'];
    const content = http.routers['router-site-ffffffff'];
    expect(https.rule.startsWith(sourceRule)).toBe(true);
    expect(https.priority).toBe(WWW_REDIRECT_PRIORITY);
    expect(httpR.priority).toBe(WWW_REDIRECT_PRIORITY);
    // Content route: priority 0 → Traefik uses the rule length; the redirect must beat it.
    expect(content.priority).toBe(0);
    expect(WWW_REDIRECT_PRIORITY).toBeGreaterThan(content.rule.length);
    expect(WWW_REDIRECT_PRIORITY).toBeGreaterThan(10);
  });

  it('master routing is unchanged: root 1 / wildcard −10 stay below the www redirect, which still wins', () => {
    const master = {
      role: 'MASTER', parentId: null, entryPoints: EPS, domains: [],
      children: [{
        name: 'corp-demo', containerName: 'traefik-corp-demo', wafEnabled: false, wafContainerName: null, wafPort: 8080,
        entryPoints: [{ routingMode: 'HTTP', port: 80 }],
        domains: [domain('example.test', [route('99999999-7', 'site', '@')], { wwwRedirect: 'APEX_TO_WWW' })],
      }],
    };
    const http = gen(master);
    expect(http.routers['router-example-test-root'].priority).toBe(1);
    expect(http.routers['router-example-test-wildcard'].priority).toBe(-10);
    expect(http.routers['redirect-example-test-root'].priority).toBe(1);
    expect(http.routers['redirect-www-example-test-https'].priority).toBe(WWW_REDIRECT_PRIORITY);
    expect(http.routers['redirect-www-example-test-http'].priority).toBe(WWW_REDIRECT_PRIORITY);
  });
});

describe('www redirect on an internal dispatcher — no websecure / letsencrypt router', () => {
  // Prod logged, on every dispatcher reload: "EntryPoint doesn't exist entryPointName=websecure
  // routerName=redirect-www-<domain>-https" + "nonexistent certificate resolver letsencrypt".
  // Internal dispatchers have neither (TLS terminates at the Master); the -https
  // router was emitted through the blanket `websecure` fallback.
  const internal = (domains: unknown[], entryPoints: unknown[] = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }]) =>
    ({ role: 'DISPATCHER', parentId: 'master-id', children: [], entryPoints, domains });
  const wwwDomain = () => domain('example.test', [route('12121212-8', 'site', '@')], { wwwRedirect: 'APEX_TO_WWW' });

  it.each([
    ['web entrypoint only (prod)', undefined],
    ['no entrypoint rows (legacy fallback)', []],
    ['a stray websecure row in DB', EPS],
  ])('%s → only the -http redirect router, on web', (_label, eps) => {
    const http = gen(eps === undefined ? internal([wwwDomain()]) : internal([wwwDomain()], eps));
    expect(http.routers['redirect-www-example-test-https']).toBeUndefined();
    expect(http.routers['redirect-www-example-test-http']).toMatchObject({
      entryPoints: ['web'], middlewares: ['redirect-www-example-test'], priority: WWW_REDIRECT_PRIORITY,
    });
    expect(http.middlewares['redirect-www-example-test']).toBeDefined();
    const yaml = JSON.stringify(http);
    expect(yaml).not.toContain('websecure');
    expect(yaml).not.toContain('letsencrypt');
  });

  it('a standalone dispatcher and a master keep both www routers, -https on websecure with the resolver', () => {
    const standaloneHttp = gen(standalone([wwwDomain()]));
    expect(standaloneHttp.routers['redirect-www-example-test-https']).toMatchObject({
      entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt' }, priority: WWW_REDIRECT_PRIORITY,
    });
    expect(standaloneHttp.routers['redirect-www-example-test-http'].entryPoints).toEqual(['web']);

    const master = {
      role: 'MASTER', parentId: null, entryPoints: EPS, domains: [],
      children: [{
        name: 'corp-demo', containerName: 'traefik-corp-demo', wafEnabled: false, wafContainerName: null, wafPort: 8080,
        entryPoints: [{ routingMode: 'HTTP', port: 80 }], domains: [wwwDomain()],
      }],
    };
    const masterHttp = gen(master);
    expect(masterHttp.routers['redirect-www-example-test-https']).toMatchObject({ entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt' } });
    expect(masterHttp.routers['redirect-www-example-test-http'].entryPoints).toEqual(['web']);
  });
});
