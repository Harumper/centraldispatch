// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A3 — routers follow the domain's certMode:
 *  - HTTP_PER_HOST child domain → one router per known host (root + each active route's
 *    sub-domain), Host() rules, tls WITHOUT domains, resolver letsencrypt-http, NO HostRegexp
 *    wildcard router, NO wildcard SAN; wildcard routes skipped with a warning; per-host
 *    http→https redirects; www redirect on the HTTP resolver without domains;
 *  - DNS_WILDCARD domain on the same instance untouched (letsencrypt, wildcard SANs);
 *  - own/standalone routes pick the resolver from their domain's mode;
 *  - wildcard SAN analyze/sync neutralised for a per-host domain.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { perHostTargets, resolverForDomain } from '../src/services/traefik/acmeModes.js';
import { MASTER_PER_HOST, STANDALONE_PER_HOST, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS } from './fixtures/acmeBaseline.js';

type Router = { rule: string; entryPoints: string[]; middlewares?: string[]; tls?: { certResolver?: string; domains?: unknown[] }; service: string; priority?: number };
type Http = { routers: Record<string, Router>; middlewares: Record<string, unknown> };

let domainRow: Record<string, unknown> = {};
const domainUpdate = jest.fn(async (a: { data: Record<string, unknown> }) => ({ id: 'd1', ...a.data }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { domain: { findUnique: async () => domainRow, update: domainUpdate } } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { UPDATE: 'UPDATE' }, AuditCategory: { DOMAIN: 'DOMAIN' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}) } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
const wildcards = (await import('../src/routes/domains/wildcards.js')).default;
const app = express(); app.use(express.json()); app.use('/domains', wildcards);

const gen = (instance: unknown): Http => (generateDynamicConfig(instance as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS } as never) as { http: Http }).http;
const routersOf = (http: Http, prefix: string) => Object.keys(http.routers).filter(k => k.startsWith(prefix)).sort();

describe('Master: HTTP_PER_HOST child domain (shop.example.test)', () => {
  let warn: ReturnType<typeof jest.spyOn>; let http: Http;
  beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); http = gen(MASTER_PER_HOST); });

  it('one router per known host: root, www, app (deduplicated across two routes) — nothing for the wildcard routes', () => {
    expect(routersOf(http, 'router-shop-example-test')).toEqual(['router-shop-example-test-host-app', 'router-shop-example-test-host-www', 'router-shop-example-test-root']);
    expect(http.routers['router-shop-example-test-root'].rule).toBe('Host(`shop.example.test`)');
    expect(http.routers['router-shop-example-test-host-app'].rule).toBe('Host(`app.shop.example.test`)');
    expect(http.routers['router-shop-example-test-host-www'].rule).toBe('Host(`www.shop.example.test`)');
    expect(Object.keys(http.routers).some(k => k.includes('shop-example-test') && k.endsWith('-wildcard'))).toBe(false);
    expect(Object.values(http.routers).filter(r => r.rule.includes('shop[.]example[.]test'))).toEqual([]); // no HostRegexp for that domain
    const skipped = warn.mock.calls.map(c => String(c[0])).filter(m => m.includes('HTTP_PER_HOST'));
    expect(skipped).toEqual([expect.stringContaining('"anything"'), expect.stringContaining('"dotted"')]);
    warn.mockRestore();
  });

  it('tls on the HTTP-01 resolver with NO domains (cert derived from Host); the wildcardSans column is ignored', () => {
    for (const k of routersOf(http, 'router-shop-example-test')) {
      expect(http.routers[k].tls).toEqual({ certResolver: 'letsencrypt-http' });
      expect(http.routers[k].service).toBe('service-dispatcher-traefik-lab');
      expect(http.routers[k].entryPoints).toEqual(['websecure']);
    }
    expect(JSON.stringify(http)).not.toContain('*.shop.example.test');
    expect(JSON.stringify(http)).not.toContain('*.ignored.shop.example.test');
    warn.mockRestore();
  });

  it('http→https redirects per host (ACME path excluded) and www redirect -https router on the HTTP resolver without domains', () => {
    expect(routersOf(http, 'redirect-shop-example-test')).toEqual(['redirect-shop-example-test-host-app', 'redirect-shop-example-test-host-www', 'redirect-shop-example-test-root']);
    expect(http.routers['redirect-shop-example-test-host-app'].rule).toBe('Host(`app.shop.example.test`) && !PathPrefix(`/.well-known/acme-challenge/`)');
    expect(http.routers['redirect-shop-example-test-host-app'].middlewares).toEqual(['redirect-to-https']);
    expect(http.routers['redirect-www-shop-example-test-https'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(http.routers['redirect-www-shop-example-test-https'].rule).toBe('Host(`www.shop.example.test`) && !PathPrefix(`/.well-known/acme-challenge/`)');
    warn.mockRestore();
  });

  it('the DNS_WILDCARD sibling (lab.example.test) is untouched: root + regexp, wildcard SANs, letsencrypt, lan-only', () => {
    expect(routersOf(http, 'router-lab-example-test')).toEqual(['router-lab-example-test-root', 'router-lab-example-test-wildcard']);
    expect(http.routers['router-lab-example-test-root'].tls).toEqual({ certResolver: 'letsencrypt', domains: [{ main: 'lab.example.test', sans: ['*.lab.example.test', '*.phd.lab.example.test'] }] });
    expect(http.routers['router-lab-example-test-wildcard'].rule).toBe('HostRegexp(`^[a-z0-9.-]+[.]lab[.]example[.]test$`)');
    warn.mockRestore();
  });

  it("the Master's own per-host domain routes use letsencrypt-http (cert already derived from Host)", () => {
    expect(http.routers['router-own-a1a1a1a1'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(http.routers['router-grafana-a2a2a2a2'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(http.routers['router-grafana-a2a2a2a2'].rule).toBe('Host(`grafana.own.example.test`)');
    warn.mockRestore();
  });
});

describe('standalone dispatcher, per-host domain', () => {
  it('routes on letsencrypt-http; the `*` route still gets its HostRegexp router (per-route TLS always derived from the rule, as before) with a warning-free config', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const http = gen(STANDALONE_PER_HOST);
    expect(http.routers['router-root-c1c1c1c1'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(http.routers['router-grafana-c2c2c2c2'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(http.routers['router-any-c3c3c3c3'].rule).toBe('HostRegexp(`^[a-z0-9.-]+[.]solo[.]example[.]test$`)');
    expect(http.routers['redirect-www-solo-example-test-https'].tls).toEqual({ certResolver: 'letsencrypt-http' });
    expect(JSON.stringify(http)).not.toContain('"domains"');
    warn.mockRestore();
  });
});

describe('helpers', () => {
  it('perHostTargets: root first, concrete hosts deduplicated in order, wildcards skipped; resolverForDomain by mode', () => {
    expect(perHostTargets({ name: 'x.test', routes: [{ subdomain: 'b', name: 'b' }, { subdomain: '@' }, { subdomain: 'a' }, { subdomain: 'b', name: 'b2' }, { subdomain: '*', name: 'w' }, { subdomain: '*.api', name: 'd' }] }))
      .toEqual({ hosts: ['x.test', 'b.x.test', 'a.x.test'], skipped: ['w', 'd'] });
    expect(resolverForDomain({ certMode: 'HTTP_PER_HOST' })).toBe('letsencrypt-http');
    expect(resolverForDomain({ certMode: 'DNS_WILDCARD' })).toBe('letsencrypt');
    expect(resolverForDomain({})).toBe('letsencrypt');
  });
});

describe('wildcard SANs endpoints in per-host mode', () => {
  beforeEach(() => { domainUpdate.mockClear(); });
  it('analyze → empty analysis flagged perHostMode; sync → 400, nothing written', async () => {
    domainRow = { id: 'd1', name: 'shop.example.test', certMode: 'HTTP_PER_HOST', wildcardSans: ['*.old.shop.example.test'], routes: [{ subdomain: 'api.phd', name: 'deep' }] };
    const a = await request(app).get('/domains/d1/wildcards/analyze').expect(200);
    expect(a.body).toEqual({ domainName: 'shop.example.test', currentWildcards: ['*.old.shop.example.test'], suggestions: [], missingCount: 0, unusedCount: 0, perHostMode: true });
    const s = await request(app).post('/domains/d1/wildcards/sync').send({}).expect(400);
    expect(s.body.error).toMatch(/HTTP_PER_HOST/);
    expect(domainUpdate).not.toHaveBeenCalled();
  });
  it('DNS_WILDCARD domain: analysis still suggests the deep wildcard (unchanged)', async () => {
    domainRow = { id: 'd1', name: 'lab.example.test', certMode: 'DNS_WILDCARD', wildcardSans: [], routes: [{ subdomain: 'api.phd', name: 'deep' }] };
    const a = await request(app).get('/domains/d1/wildcards/analyze').expect(200);
    expect(a.body.perHostMode).toBe(false);
    expect(a.body.suggestions.map((s: { wildcard: string }) => s.wildcard)).toEqual(['*.phd.lab.example.test']);
    expect(a.body.missingCount).toBe(1);
  });
});
