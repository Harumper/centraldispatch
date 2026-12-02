// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L2 — per-provider ACME:
 *  - all-OVH setup: static resolvers, env and fingerprint BYTE-IDENTICAL to pre-L2 (non-regression);
 *  - Cloudflare hub: only `letsencrypt-dns-cloudflare` (acme-cloudflare.json, provider cloudflare),
 *    CF_DNS_API_TOKEN (+ CF_ZONE_API_TOKEN) injected, no OVH_*, routers reference the new resolver;
 *  - mixed instance (OVH hub + a domain emitting through its own Cloudflare credential): both
 *    resolvers with distinct storages, each router on its provider's resolver, both env sets;
 *  - fingerprint changes with the provider / an extra credential, never contains a secret.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';
import { dnsResolverName, dnsAcmeStorage, dnsProvidersInScope, resolverForDomain, emissionProvider } from '../src/services/traefik/acmeModes.js';
import { emissionCredentials, emissionFingerprintMaterial } from '../src/services/traefik/emissionCredentials.js';
import { hashText } from '../src/services/traefik/staticDrift.js';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test' }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ decrypt: (v: string | null | undefined) => v ?? null, encrypt: (v: string | null | undefined) => v ?? null }));

type Static = typeof import('../src/services/traefik/staticConfigGenerator.js').generateStaticConfig;
type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Dyn = typeof import('../src/services/traefik/dynamicConfigGenerator.js').generateDynamicConfig;
type Fp = typeof import('../src/services/traefik/staticDrift.js').envFingerprint;
type EnvFor = typeof import('../src/services/traefik/composeGenerator.js').envForCredential;
let buildDnsEnvVars: typeof import('../src/services/traefik/composeGenerator.js').buildDnsEnvVars;
let generateStaticConfig: Static; let generateDockerCompose: Gen; let generateDynamicConfig: Dyn; let envFingerprint: Fp; let envForCredential: EnvFor;
beforeAll(async () => {
  ({ generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js'));
  ({ generateDockerCompose, envForCredential, buildDnsEnvVars } = await import('../src/services/traefik/composeGenerator.js'));
  ({ generateDynamicConfig } = await import('../src/services/traefik/dynamicConfigGenerator.js'));
  ({ envFingerprint } = await import('../src/services/traefik/staticDrift.js'));
});

const settings = (dnsProvider: string) => ({ acmeEmail: 'ops@example.test', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory', acmeChallengeType: 'DNS', dnsProvider, dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'] });
const OVH = { id: 'k1', provider: 'OVH', updatedAt: new Date('2026-09-01'), endpoint: 'ovh-eu', appKey: 'k', appSecret: 's', consumerKey: 'c' };
const CF = { id: 'cf1', provider: 'CLOUDFLARE', updatedAt: new Date('2026-10-01'), apiToken: 'cf-token', zoneApiToken: null as string | null };
const EPS = [
  { name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP', proxyProtocol: false, forwardedHeaders: true, certResolver: null },
  { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', proxyProtocol: false, forwardedHeaders: true, certResolver: 'letsencrypt' },
];
const master = (domains: unknown[], children: unknown[] = []) => ({
  id: 'm', name: 'master', role: 'MASTER', parentId: null, containerName: 'traefik-master', dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, entryPoints: EPS, config: null, domains, children,
});
type Resolvers = Record<string, { acme: Record<string, unknown> }>;
const resolvers = (inst: unknown, gs: unknown) => (generateStaticConfig(inst as never, gs as never) as { certificatesResolvers?: Resolvers }).certificatesResolvers!;
// lot C2: the compose file carries the variable NAMES only; the values are what the container gets (buildDnsEnvVars)
const env = async (inst: { containerName: string }, ctx: unknown) => {
  const names = (await generateDockerCompose(inst as never, '/cfg', ctx as never)).services[inst.containerName].environment ?? [];
  const values = buildDnsEnvVars(ctx as never, inst as never);
  expect(names).toEqual(values.map((e) => e.split('=')[0]));
  return values;
};
const domain = (name: string, extra: Record<string, unknown> = {}) => ({ id: name, name, certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', wwwRedirect: 'NONE', routes: [{ id: 'r1', name: `${name}-route`, type: 'HTTP', subdomain: 'app', serviceUrl: 'http://10.0.0.1:80', enabled: true, tlsEnabled: true, certResolver: 'letsencrypt', priority: 0, middlewares: [], service: { id: 's1', name: 'svc', archivedAt: null, backends: [] } }], ...extra });

describe('acmeModes per provider', () => {
  it('names and storages: OVH keeps the legacy resolver/acme.json; others get letsencrypt-dns-<p> / acme-<p>.json', () => {
    expect(dnsResolverName('OVH')).toBe('letsencrypt'); expect(dnsResolverName(null)).toBe('letsencrypt');
    expect(dnsResolverName('CLOUDFLARE')).toBe('letsencrypt-dns-cloudflare');
    expect(dnsAcmeStorage('OVH')).toBe('/letsencrypt/acme.json'); expect(dnsAcmeStorage('CLOUDFLARE')).toBe('/letsencrypt/acme-cloudflare.json');
  });
  it('lot D3 — the provider in scope is the hub\'s, alone (no domain-level credential); per-host domains use HTTP-01', () => {
    expect(dnsProvidersInScope('OVH')).toEqual(['OVH']);
    expect(dnsProvidersInScope('CLOUDFLARE')).toEqual(['CLOUDFLARE']);
    expect(dnsProvidersInScope(null)).toEqual(['OVH']);
    expect(emissionProvider(null)).toBe('OVH');
    expect(resolverForDomain({ certMode: 'DNS_WILDCARD' }, 'CLOUDFLARE')).toBe('letsencrypt-dns-cloudflare');
    expect(resolverForDomain({ certMode: 'HTTP_PER_HOST' }, 'OVH')).toBe('letsencrypt-http');
    expect(resolverForDomain({}, 'OVH')).toBe('letsencrypt');
  });
});

describe('all-OVH setup is byte-identical to pre-L2', () => {
  it('static: only letsencrypt with the historical block; env: the four OVH_* in order; fingerprint: id:updatedAt', async () => {
    const inst = master([domain('a.example.test')]);
    const r = resolvers(inst, settings('OVH'));
    expect(Object.keys(r)).toEqual(['letsencrypt']);
    expect(r.letsencrypt.acme).toEqual({ email: 'ops@example.test', storage: '/letsencrypt/acme.json', caServer: settings('OVH').acmeServer, dnsChallenge: { provider: 'ovh', propagation: { delayBeforeChecks: '30s' }, resolvers: ['1.1.1.1:53'] } });
    const ctx = { globalSettings: settings('OVH'), ovhCredential: OVH };
    const e = await env(inst, ctx);
    expect(e.filter(v => /^(OVH_|CF_)/.test(v))).toEqual(['OVH_ENDPOINT=ovh-eu', 'OVH_APPLICATION_KEY=k', 'OVH_APPLICATION_SECRET=s', 'OVH_CONSUMER_KEY=c']);
    expect(envFingerprint(ctx as never, inst as never)).toBe(hashText('k1:2026-09-01T00:00:00.000Z'));
    // legacy fixture without `provider` is still an OVH credential
    const { provider: _p, ...legacy } = OVH; void _p;
    expect(envFingerprint({ globalSettings: settings('OVH'), ovhCredential: legacy } as never, inst as never)).toBe(hashText('k1:2026-09-01T00:00:00.000Z'));
    const dyn = generateDynamicConfig(inst as never, { globalSettings: settings('OVH') } as never) as { http: { routers: Record<string, { tls?: { certResolver?: string } }> } };
    expect(Object.values(dyn.http.routers).filter(x => x.tls?.certResolver).map(x => x.tls!.certResolver)).toEqual(['letsencrypt']);
  });
});

describe('Cloudflare hub', () => {
  it('static: only letsencrypt-dns-cloudflare on acme-cloudflare.json; env: CF_DNS_API_TOKEN (+ zone token when set), no OVH_*; routers use the new resolver', async () => {
    const inst = master([domain('cf.example.test')]);
    const r = resolvers(inst, settings('CLOUDFLARE'));
    expect(Object.keys(r)).toEqual(['letsencrypt-dns-cloudflare']);
    expect(r['letsencrypt-dns-cloudflare'].acme).toMatchObject({ storage: '/letsencrypt/acme-cloudflare.json', dnsChallenge: { provider: 'cloudflare', resolvers: ['1.1.1.1:53'] } });
    const e = await env(inst, { globalSettings: settings('CLOUDFLARE'), ovhCredential: CF });
    expect(e.filter(v => /^(OVH_|CF_)/.test(v))).toEqual(['CF_DNS_API_TOKEN=cf-token']);
    const e2 = await env(inst, { globalSettings: settings('CLOUDFLARE'), ovhCredential: { ...CF, zoneApiToken: 'zone-token' } });
    expect(e2.filter(v => v.startsWith('CF_'))).toEqual(['CF_DNS_API_TOKEN=cf-token', 'CF_ZONE_API_TOKEN=zone-token']);
    const dyn = generateDynamicConfig(inst as never, { globalSettings: settings('CLOUDFLARE') } as never) as { http: { routers: Record<string, { tls?: { certResolver?: string } }> } };
    expect(new Set(Object.values(dyn.http.routers).filter(x => x.tls?.certResolver).map(x => x.tls!.certResolver))).toEqual(new Set(['letsencrypt-dns-cloudflare']));
    const fp = envFingerprint({ globalSettings: settings('CLOUDFLARE'), ovhCredential: CF } as never, inst as never);
    expect(fp).toBe(hashText('CLOUDFLARE:cf1:2026-10-01T00:00:00.000Z'));
    expect(fp).not.toBe(envFingerprint({ globalSettings: settings('OVH'), ovhCredential: OVH } as never, inst as never));
  });
});

describe('lot D3 — no mixed instance any more (every domain issues through the hub)', () => {
  it('one resolver (the hub\'s), every router on it, one env set; a second credential is never injected', async () => {
    const inst = master([domain('ovh.example.test'), domain('cf.example.test')]);
    expect(Object.keys(resolvers(inst, settings('OVH')))).toEqual(['letsencrypt']);
    const dyn = generateDynamicConfig(inst as never, { globalSettings: settings('OVH') } as never) as { http: { routers: Record<string, { tls?: { certResolver?: string } }> } };
    expect([...new Set(Object.values(dyn.http.routers).map((x) => x.tls?.certResolver).filter(Boolean))]).toEqual(['letsencrypt']);
    const ctx = { globalSettings: settings('OVH'), ovhCredential: OVH };
    expect((await env(inst, ctx)).filter(v => /^(OVH_|CF_)/.test(v))).toEqual(['OVH_ENDPOINT=ovh-eu', 'OVH_APPLICATION_KEY=k', 'OVH_APPLICATION_SECRET=s', 'OVH_CONSUMER_KEY=c']);
    expect(emissionFingerprintMaterial(emissionCredentials(ctx as never, inst as never))).toBe('k1:2026-09-01T00:00:00.000Z');
    expect(envForCredential({ provider: 'ROUTE53', id: 'x' })).toEqual([]); // not wired yet → nothing injected
  });
});
