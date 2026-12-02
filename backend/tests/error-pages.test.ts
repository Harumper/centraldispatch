// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Branded error pages — the page (self-contained, status injected), its server, the generated
 * config (Master catch-all far below every router, never ACME, no certResolver; 5xx only on the
 * real routes; dispatchers: catch-all + opt-in « brand all errors »), and the error-page container
 * (hardened, code-owned spec, idempotent, only app-owned networks).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import http from 'http';
import type { AddressInfo } from 'net';
import { renderErrorPage, parseStatus, pickLang } from '../src/errorPages/errorPage.js';
import { createErrorHandler } from '../src/errorPages/errorServer.js';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { CATCH_ALL_PRIORITY } from '../src/services/traefik/errorPagesConfig.js';

type Router = { rule: string; service: string; entryPoints: string[]; priority?: number; tls?: Record<string, unknown>; middlewares?: string[] };
type Http = { routers: Record<string, Router>; services: Record<string, { loadBalancer: { servers: Array<{ url: string }> } }>; middlewares: Record<string, { errors?: { status: string[]; service: string; query: string } }> };
const EPS = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }];
const svc = () => ({ lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null, lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, backends: [{ port: 8080, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }] });
const route = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: '', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0, stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null, service: svc(), ...over });
const domain = (name: string, routes: unknown[]) => ({ name, certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], localCertificate: null, routes });
const MASTER = { role: 'MASTER', parentId: null, containerName: 'traefik-edge', entryPoints: EPS, domains: [], children: [{ name: 'lab', containerName: 'traefik-lab', wafEnabled: false, wafContainerName: null, wafPort: 8080, entryPoints: [{ routingMode: 'HTTP', port: 80 }], domains: [domain('lab.example.test', [route('aaaaaaaa-1', 'app')])] }] };
const DISPATCHER = { role: 'DISPATCHER', parentId: 'm1', parent: { containerName: 'traefik-edge' }, containerName: 'traefik-lab', children: [], entryPoints: [EPS[0]],
  domains: [domain('lab.example.test', [route('bbbbbbbb-2', 'site', { brandAllErrors: true }), route('cccccccc-3', 'api')])] };
const gen = (i: unknown): Http => (generateDynamicConfig(i as never, { globalSettings: null }) as { http: Http }).http;

describe('the page', () => {
  it('injects the status, picks fr/en, renders an unknown site as 404', () => {
    expect(renderErrorPage({ status: 502, lang: 'fr', logo: null })).toMatch(/<p class="code">502<\/p>[\s\S]*Service indisponible/);
    expect(renderErrorPage({ status: 418, lang: 'en', logo: null })).toContain('Request not completed');
    expect(renderErrorPage({ status: null, lang: 'en', logo: null })).toMatch(/<p class="code">404<\/p>[\s\S]*Site not found/);
    expect([parseStatus('503'), parseStatus('200'), parseStatus('5x'), parseStatus(undefined)]).toEqual([503, null, null, null]);
    expect([pickLang('fr-FR,fr;q=0.9'), pickLang('en-US'), pickLang(undefined)]).toEqual(['fr', 'en', 'en']);
  });
  it('is self-contained: no script, no external resource — the logo is a data URI', () => {
    const page = renderErrorPage({ status: 500, lang: 'en', logo: 'data:image/png;base64,AAAA' });
    expect(page).not.toMatch(/<script|@import|url\(|<link/i);
    expect([...page.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])).toEqual(['data:image/png;base64,AAAA']);
  });
});

describe('the logo', () => {
  it('125 % of a relative-width wrapper, from the 768 px V2 source (sharp on high-density screens), inline (< 96 KiB base64)', async () => {
    const { readFileSync } = await import('fs');
    const png = readFileSync(new URL('../assets/cd-error-logo.png', import.meta.url));
    expect(png.readUInt32BE(16)).toBe(768); // IHDR width: ~225 CSS px shown, 3× covered
    expect(Math.ceil(png.length / 3) * 4).toBeLessThan(96 * 1024);
    const page = renderErrorPage({ status: 404, lang: 'en', logo: 'data:image/png;base64,AAAA' });
    expect(page).toContain('<div class="logo"><img src="data:image/png;base64,AAAA" alt="CentralDispatch"></div>');
    expect(page).toMatch(/\.logo\{width:min\(11\.25rem,64vw\)/);
    expect(page).toMatch(/\.logo img\{[^}]*width:125%[^}]*height:auto/);
  });
  it('no absolute unit anywhere in the page (px, mm, cm, in, pt, pc) — relative units only', () => {
    const page = renderErrorPage({ status: 502, lang: 'en', logo: 'data:image/png;base64,AAAA' }).replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/, '');
    expect(page).not.toMatch(/\d(px|mm|cm|in|pt|pc)\b/);
    expect(page).not.toMatch(/\swidth="\d+"|\sheight="\d+"/);
  });
});

describe('the server', () => {
  const get = async (path: string, method = 'GET') => {
    const server = http.createServer(createErrorHandler(null)).listen(0);
    const { port } = server.address() as AddressInfo;
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'accept-language': 'fr' } });
    const out = { status: r.status, body: await r.text(), csp: r.headers.get('content-security-policy') };
    server.close();
    return out;
  };
  it('/__cd_error/{status} → that status; anything else → 404 « site introuvable »; strict CSP', async () => {
    expect(await get('/__cd_error/503')).toMatchObject({ status: 503, body: expect.stringContaining('Service indisponible') });
    expect(await get('/some/path')).toMatchObject({ status: 404, body: expect.stringContaining('Site introuvable') });
    expect((await get('/__cd_error/abc')).status).toBe(404);
    expect((await get('/__cd_error/502')).csp).toBe("default-src 'none'; img-src data:; style-src 'unsafe-inline'");
    expect((await get('/__cd_error/502', 'HEAD')).body).toBe('');
  });
});

describe('generated config — Master', () => {
  const h = gen(MASTER);
  it('the error service points at the Master\'s error-page container; 5xx only (a backend API keeps its 4xx bodies)', () => {
    expect(h.services['cd-errors'].loadBalancer.servers).toEqual([{ url: 'http://traefik-edge-errors:8080' }]);
    expect(h.middlewares['cd-errors'].errors).toEqual({ status: ['500-599'], service: 'cd-errors', query: '/__cd_error/{status}' });
  });
  it('branded on the content routers to the dispatcher, never on redirect routers', () => {
    for (const [name, r] of Object.entries(h.routers)) {
      if (!r.service.startsWith('service-dispatcher-')) continue;
      expect(r.middlewares?.includes('cd-errors')).toBe(!(r.middlewares ?? []).some((m) => m.includes('redirect')));
      if (name.startsWith('redirect-')) expect(r.middlewares).not.toContain('cd-errors');
    }
    expect(h.routers['router-lab-example-test-root'].middlewares).toContain('cd-errors');
  });
  it('catch-all: far below EVERY router, never the ACME challenge, https without certResolver (no ACME for arbitrary hosts)', () => {
    const http_ = h.routers['cd-catch-all-http']; const https = h.routers['cd-catch-all-https'];
    expect(http_).toMatchObject({ service: 'cd-errors', entryPoints: ['web'], priority: CATCH_ALL_PRIORITY });
    expect(https).toMatchObject({ service: 'cd-errors', entryPoints: ['websecure'], priority: CATCH_ALL_PRIORITY, tls: {} });
    expect(https.tls).not.toHaveProperty('certResolver');
    for (const r of [http_, https]) expect(r.rule).toBe('PathPrefix(`/`) && !PathPrefix(`/.well-known/acme-challenge/`)');
    const others = Object.entries(h.routers).filter(([n]) => !n.startsWith('cd-catch-all-')).map(([, r]) => r.priority ?? 0);
    expect(Math.min(...others)).toBeGreaterThan(CATCH_ALL_PRIORITY);
  });
});

describe('generated config — routes the Master serves itself', () => {
  it('its own content routers get 5xx branding; an opted-in route gets 400-599 instead; an API route keeps its 4xx bodies', () => {
    const h = gen({ ...MASTER, children: [], domains: [domain('direct.example.test', [route('dddddddd-4', 'site', { brandAllErrors: true }), route('eeeeeeee-5', 'api')])] });
    expect(h.routers['router-api-eeeeeeee'].middlewares).toContain('cd-errors');
    expect(h.routers['router-api-eeeeeeee'].middlewares).not.toContain('cd-errors-all');
    expect(h.routers['router-site-dddddddd'].middlewares).toContain('cd-errors-all');
    expect(h.routers['router-site-dddddddd'].middlewares).not.toContain('cd-errors');
    expect(h.middlewares['cd-errors-all'].errors?.status).toEqual(['400-599']);
    for (const [n, r] of Object.entries(h.routers)) if (n.startsWith('redirect-')) expect(r.middlewares ?? []).not.toContain('cd-errors');
  });
});

describe('generated config — dispatchers', () => {
  it('internal dispatcher: catch-all for its unknown hosts (branded 404) + 400-599 ONLY on the opted-in route', () => {
    const h = gen(DISPATCHER);
    expect(h.services['cd-errors'].loadBalancer.servers).toEqual([{ url: 'http://traefik-edge-errors:8080' }]);
    expect(h.routers['cd-catch-all-http']).toMatchObject({ service: 'cd-errors', entryPoints: ['web'], priority: CATCH_ALL_PRIORITY });
    expect(h.routers['cd-catch-all-https']).toBeUndefined(); // no TLS on an internal dispatcher
    expect(h.middlewares['cd-errors-all'].errors?.status).toEqual(['400-599']);
    expect(h.routers['router-site-bbbbbbbb'].middlewares).toContain('cd-errors-all');
    expect(h.routers['router-api-cccccccc'].middlewares ?? []).not.toContain('cd-errors-all'); // an API keeps its error bodies
  });
  it('a standalone instance (no Master, no error-page container) gets nothing', () => {
    const h = gen({ ...DISPATCHER, parentId: null, parent: null, entryPoints: EPS });
    expect(h.services['cd-errors']).toBeUndefined();
    expect(Object.keys(h.routers).filter((n) => n.startsWith('cd-catch-all'))).toEqual([]);
    expect(h.routers['router-site-bbbbbbbb'].middlewares ?? []).not.toContain('cd-errors-all');
  });
});
