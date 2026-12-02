// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — the Master serving CD's certificates as FILES (pure parts):
 * routers `tls: {}` (resolver + domains dropped, other TLS options kept), the ACME :80 router
 * ABOVE every generated router and without middleware, tls.yml with a DEFAULT certificate (an
 * unknown SNI never gets Traefik's self-signed one), the static config without resolvers nor DNS
 * credentials, the mounts (/certs on the Master ONLY — C4 —, no /letsencrypt in files mode), and
 * NOTHING of this in the default TRAEFIK_ACME mode.
 */
import { describe, it, expect, jest } from '@jest/globals';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test', getSettings: async () => ({}), onSettingsChange: () => {} }));
const { applyFileTls, buildTlsFile, pickDefault, ACME_ROUTER, ACME_ROUTER_PRIORITY } = await import('../src/services/certSocle/master/fileTls.js');
const { CERT_MANAGER_ALIAS, CERT_MANAGER_PORT } = await import('../src/services/certManager/role.js');
const { withMasterFileTls } = await import('../src/services/certSocle/master/masterTls.js');
const { WWW_REDIRECT_PRIORITY } = await import('../src/services/traefik/wwwRedirectGenerator.js');
const { generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js');
const { emissionCredentials } = await import('../src/services/traefik/emissionCredentials.js');
const { instanceBinds } = await import('../src/services/traefik/instanceMounts.js');
const { covers } = await import('../src/services/certSocle/master/certFiles.js');
const { uncoveredSets } = await import('../src/services/certSocle/certPlanner.js');

const FILES = { masterTlsSource: 'CD_FILES' };
const ACME = { masterTlsSource: 'TRAEFIK_ACME' };
const generated = () => ({
  http: {
    routers: {
      'shop-https': { rule: 'Host(`shop.example.test`)', entryPoints: ['websecure'], service: 's', tls: { certResolver: 'letsencrypt', domains: [{ main: 'shop.example.test', sans: ['*.shop.example.test'] }], options: 'modern' } },
      'status-https': { rule: 'Host(`status.example.test`)', entryPoints: ['websecure'], service: 's', tls: { certResolver: 'letsencrypt-http' }, priority: 1000, middlewares: ['lan-only'] },
      'redirect-www-shop-http': { rule: 'Host(`www.shop.example.test`)', entryPoints: ['web'], service: 's', priority: WWW_REDIRECT_PRIORITY, middlewares: ['redirect-www-shop'] },
      'redirect-shop-root': { rule: 'Host(`shop.example.test`) && !PathPrefix(`/.well-known/acme-challenge/`)', entryPoints: ['web'], service: 's', priority: 1, middlewares: ['redirect-to-https'] },
      'cd-catch-all': { rule: 'PathPrefix(`/`)', entryPoints: ['web'], service: 'cd-errors', priority: -1000 },
    },
    services: { s: { loadBalancer: { servers: [{ url: 'http://d:80' }] } } },
  },
  tcp: { routers: { db: { rule: 'HostSNI(`db.example.test`)', service: 'db', tls: { certResolver: 'letsencrypt' } } } },
});
const master = { role: 'MASTER', parentId: null, entryPoints: [{ name: 'web', routingMode: 'HTTP', transport: 'TCP', certResolver: null }, { name: 'websecure', routingMode: 'HTTPS', transport: 'TCP', certResolver: 'letsencrypt' }], domains: [{ certMode: 'DNS_WILDCARD' }], children: [] };

describe('dynamic config of a Master in files mode', () => {
  it('routers keep everything but the resolver: `tls: {}` (TLS options kept), HTTP and TCP', () => {
    const c = withMasterFileTls(generated(), master, FILES);
    expect(c.http.routers['shop-https'].tls).toEqual({ options: 'modern' });
    expect(c.http.routers['status-https'].tls).toEqual({});
    expect(c.http.routers['status-https'].middlewares).toEqual(['lan-only']); // routing unchanged
    expect(c.tcp.routers.db.tls).toEqual({});
  });
  it('the ACME router outranks EVERY generated router (www redirect, forceHttps, catch-all), on the HTTP entry points, no middleware, → the cert-manager (lot CM)', () => {
    const c = withMasterFileTls(generated(), master, FILES) as ReturnType<typeof generated> & { http: { routers: Record<string, { priority?: number; middlewares?: string[]; entryPoints?: string[]; rule?: string }>; services: Record<string, unknown> } };
    const acme = c.http.routers[ACME_ROUTER];
    const others = Object.entries(c.http.routers).filter(([k]) => k !== ACME_ROUTER).map(([, r]) => r.priority ?? 0);
    expect(acme.priority).toBe(ACME_ROUTER_PRIORITY);
    expect(Math.max(...others)).toBeLessThan(ACME_ROUTER_PRIORITY);
    expect([acme.rule, acme.entryPoints, acme.middlewares]).toEqual(['PathPrefix(`/.well-known/acme-challenge/`)', ['web'], undefined]);
    expect(c.http.services['cd-acme-challenge']).toEqual({ loadBalancer: { servers: [{ url: `http://${CERT_MANAGER_ALIAS}:${CERT_MANAGER_PORT}` }], passHostHeader: true } });
  });
  it('TRAEFIK_ACME (default) or not a Master → unchanged, byte for byte', () => {
    expect(JSON.stringify(withMasterFileTls(generated(), master, ACME))).toBe(JSON.stringify(generated()));
    expect(JSON.stringify(withMasterFileTls(generated(), master, null))).toBe(JSON.stringify(generated()));
    expect(JSON.stringify(withMasterFileTls(generated(), { ...master, role: 'DISPATCHER' }, FILES))).toBe(JSON.stringify(generated()));
  });
  it('an http router map is created if the config had none', () => {
    expect(Object.keys(applyFileTls({} as never, ['web'], 3000).http.routers)).toEqual([ACME_ROUTER]);
  });
});

describe('tls.yml', () => {
  const files = [
    { names: ['status.example.test'], certFile: '/certs/cd/status-1.crt', keyFile: '/certs/cd/status-1.key' },
    { names: ['*.hub.example.test', 'hub.example.test'], certFile: '/certs/cd/hub-2.crt', keyFile: '/certs/cd/hub-2.key' },
    { names: ['*.shop.example.test', 'shop.example.test', 'x.example.test'], certFile: '/certs/cd/shop-3.crt', keyFile: '/certs/cd/shop-3.key' },
  ];
  it('every certificate file, and a DEFAULT certificate for the store (an unknown SNI never gets the self-signed one)', () => {
    const t = buildTlsFile(files, 'hub.example.test') as { tls: { certificates: unknown[]; stores: { default: { defaultCertificate: { certFile: string } } } } };
    expect(t.tls.certificates).toHaveLength(3);
    expect(t.tls.stores.default.defaultCertificate.certFile).toBe('/certs/cd/hub-2.crt'); // the hub wildcard
  });
  it('without a hub wildcard: the certificate with the most names; none at all → no store entry', () => {
    expect(pickDefault(files, null)?.certFile).toBe('/certs/cd/shop-3.crt');
    expect(buildTlsFile([], null)).toEqual({ tls: { certificates: [] } });
  });
});

describe('the Master loses its ACME state in files mode — and only then', () => {
  const settings = { acmeEmail: 'ops@example.test', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory', acmeChallengeType: 'DNS', dnsProvider: 'OVH', dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'] };
  const inst = { id: 'm', name: 'master', role: 'MASTER', parentId: null, containerName: 'traefik-master', dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, config: null, entryPoints: master.entryPoints, domains: [{ certMode: 'DNS_WILDCARD' }], children: [] };
  const cred = { id: 'k1', provider: 'OVH', appKey: 'k', appSecret: 's', consumerKey: 'c', updatedAt: new Date('2026-09-01') };
  it('static config: no certificatesResolvers; legacy keeps them', () => {
    expect((generateStaticConfig(inst as never, { ...settings, ...FILES } as never) as { certificatesResolvers?: unknown }).certificatesResolvers).toBeUndefined();
    expect(Object.keys((generateStaticConfig(inst as never, settings as never) as { certificatesResolvers: object }).certificatesResolvers)).toEqual(['letsencrypt']);
  });
  it('no DNS credential injected (no OVH_* / CF_*) → the recreate fingerprint changes; legacy still injects', () => {
    expect(emissionCredentials({ globalSettings: { ...settings, ...FILES }, ovhCredential: cred }, inst as never)).toEqual([]);
    expect(emissionCredentials({ globalSettings: settings, ovhCredential: cred }, inst as never)).toHaveLength(1);
  });
  it('mounts: /certs on the Master ONLY (C4); no /letsencrypt for a Master in files mode; a dispatcher keeps /letsencrypt, never /certs', () => {
    expect(instanceBinds({ role: 'MASTER' }, '/h', ACME)).toEqual(['/h/traefik.yml:/etc/traefik/traefik.yml:ro', '/h/dynamic:/etc/traefik/dynamic', '/h/letsencrypt:/letsencrypt', expect.stringMatching(/\/cd:\/certs\/cd:ro$/)]);
    expect(instanceBinds({ role: 'MASTER' }, '/h', FILES)).toEqual(['/h/traefik.yml:/etc/traefik/traefik.yml:ro', '/h/dynamic:/etc/traefik/dynamic', expect.stringMatching(/\/cd:\/certs\/cd:ro$/)]);
    const d = instanceBinds({ role: 'DISPATCHER' }, '/h', FILES);
    expect([d.some((b) => b.endsWith(':/letsencrypt')), d.some((b) => b.includes(':/certs'))]).toEqual([true, false]);
  });
});

describe('coverage — what is already served is never re-issued', () => {
  it('exact name or a one-label wildcard', () => {
    expect([covers(['*.a.test'], 'x.a.test'), covers(['*.a.test'], 'a.test'), covers(['*.a.test'], 'y.x.a.test'), covers(['a.test'], 'a.test')]).toEqual([true, false, false, true]);
  });
  it('certificates imported per host (Traefik letsencrypt-http style) cover the planned SAN set → nothing to issue; a new host → only that host', () => {
    const plan = [{ names: ['api.status.test', 'status.test'], challenge: 'HTTP01' as const }, { names: ['*.shop.test', 'shop.test'], challenge: 'DNS01' as const }];
    const served = [{ names: ['status.test'] }, { names: ['api.status.test'] }, { names: ['*.shop.test', 'shop.test'] }];
    expect(uncoveredSets(plan, served)).toEqual([]);
    expect(uncoveredSets([{ names: ['api.status.test', 'new.status.test', 'status.test'], challenge: 'HTTP01' }], served)).toEqual([{ names: ['new.status.test'], challenge: 'HTTP01' }]);
    expect(uncoveredSets(plan, [{ names: ['shop.test'] }])).toEqual([plan[0], plan[1]]); // DNS-01 set re-issued whole
  });
});
