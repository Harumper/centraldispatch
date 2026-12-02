// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A2 — static config declares certificate resolvers from the domains' certMode:
 *  - all DNS_WILDCARD (or no domain) → only `letsencrypt` (DNS-01, acme.json), OVH_* injected — as before;
 *  - mixed → `letsencrypt` + `letsencrypt-http` (HTTP-01 on the HTTP entry point, acme-http.json);
 *  - all HTTP_PER_HOST → only `letsencrypt-http`, NO OVH_* injected, env fingerprint = 'none';
 *  - Master scope includes its children's domains; internal dispatcher still emits nothing.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';
import { certModesInScope, needsDnsResolver, needsHttpResolver } from '../src/services/traefik/acmeModes.js';
import { hashText } from '../src/services/traefik/staticDrift.js';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test' }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ decrypt: (v: string | null | undefined) => v ?? null, encrypt: (v: string | null | undefined) => v ?? null }));

type Static = typeof import('../src/services/traefik/staticConfigGenerator.js').generateStaticConfig;
type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Fp = typeof import('../src/services/traefik/staticDrift.js').envFingerprint;
let generateStaticConfig: Static; let generateDockerCompose: Gen; let envFingerprint: Fp;
beforeAll(async () => {
  ({ generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js'));
  ({ generateDockerCompose } = await import('../src/services/traefik/composeGenerator.js'));
  ({ envFingerprint } = await import('../src/services/traefik/staticDrift.js'));
});

const globalSettings = { acmeEmail: 'ops@example.test', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory', acmeChallengeType: 'DNS', dnsProvider: 'OVH', dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'] };
const credentialContext = { globalSettings, ovhCredential: { id: 'k1', updatedAt: new Date('2026-09-01'), endpoint: 'ovh-eu', appKey: 'k', appSecret: 's', consumerKey: 'c' } };
const EPS = [
  { name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP', proxyProtocol: false, forwardedHeaders: true, certResolver: null },
  { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', proxyProtocol: false, forwardedHeaders: true, certResolver: 'letsencrypt' },
];
const d = (certMode?: string) => (certMode ? { certMode } : {});
const master = (domains: unknown[], childDomains: unknown[] = []) => ({
  id: 'm', name: 'master', role: 'MASTER', parentId: null, containerName: 'traefik-master', dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, entryPoints: EPS, config: null, domains, children: [{ domains: childDomains }],
});
type Resolvers = Record<string, { acme: Record<string, unknown> }>;
const resolvers = (inst: unknown) => (generateStaticConfig(inst as never, globalSettings as never) as { certificatesResolvers?: Resolvers }).certificatesResolvers;
const ovhInjected = async (inst: { containerName: string }) => ((await generateDockerCompose(inst as never, '/cfg', credentialContext as never)).services[inst.containerName].environment ?? []).includes('OVH_APPLICATION_KEY'); // lot C2: names only in the compose file

describe('acmeModes helpers', () => {
  it('scope = own + children domains; missing certMode counts as DNS_WILDCARD; no domain → DNS resolver kept', () => {
    expect(certModesInScope({ domains: [d(), d('HTTP_PER_HOST')], children: [{ domains: [d('DNS_WILDCARD')] }] })).toEqual({ total: 3, dnsWildcard: 2, httpPerHost: 1 });
    expect(needsDnsResolver({ domains: [] })).toBe(true);
    expect(needsHttpResolver({ domains: [] })).toBe(false);
    expect(needsDnsResolver({ domains: [d('HTTP_PER_HOST')] })).toBe(false);
  });
});

describe('static resolvers by mode', () => {
  it('all DNS_WILDCARD → only letsencrypt (DNS-01, acme.json), exactly as before; OVH_* injected', async () => {
    const inst = master([d('DNS_WILDCARD')], [d()]);
    const r = resolvers(inst)!;
    expect(Object.keys(r)).toEqual(['letsencrypt']);
    expect(r.letsencrypt.acme).toEqual({ email: 'ops@example.test', storage: '/letsencrypt/acme.json', caServer: globalSettings.acmeServer, dnsChallenge: { provider: 'ovh', propagation: { delayBeforeChecks: '30s' }, resolvers: ['1.1.1.1:53'] } });
    expect(await ovhInjected(inst)).toBe(true);
  });
  it('mixed → both resolvers, distinct storages, HTTP-01 on the HTTP entry point', () => {
    const r = resolvers(master([d('DNS_WILDCARD')], [d('HTTP_PER_HOST')]))!;
    expect(Object.keys(r).sort()).toEqual(['letsencrypt', 'letsencrypt-http']);
    expect(r['letsencrypt-http'].acme).toEqual({ email: 'ops@example.test', storage: '/letsencrypt/acme-http.json', caServer: globalSettings.acmeServer, httpChallenge: { entryPoint: 'web' } });
    expect(r.letsencrypt.acme.storage).toBe('/letsencrypt/acme.json');
    expect(r['letsencrypt-http'].acme).not.toHaveProperty('dnsChallenge');
  });
  it('all HTTP_PER_HOST → only letsencrypt-http, NO OVH_* injected, fingerprint = none', async () => {
    const inst = master([d('HTTP_PER_HOST')], [d('HTTP_PER_HOST')]);
    expect(Object.keys(resolvers(inst)!)).toEqual(['letsencrypt-http']);
    expect(await ovhInjected(inst)).toBe(false);
    expect(envFingerprint(credentialContext as never, inst as never)).toBe(envFingerprint({ globalSettings, ovhCredential: null } as never, inst as never));
    // a DNS_WILDCARD domain anywhere in scope → credential fingerprinted again
    expect(envFingerprint(credentialContext as never, master([d('HTTP_PER_HOST')], [d()]) as never)).not.toBe(envFingerprint(credentialContext as never, inst as never));
  });
  it('a child domain in HTTP_PER_HOST is enough for the Master to declare the HTTP resolver', () => {
    expect(Object.keys(resolvers(master([], [d('HTTP_PER_HOST'), d()]))!).sort()).toEqual(['letsencrypt', 'letsencrypt-http']);
  });
  it('internal dispatcher → still no resolver at all, whatever the modes', () => {
    expect(resolvers({ ...master([d('HTTP_PER_HOST')]), role: 'DISPATCHER', parentId: 'm' })).toBeUndefined();
  });
  it('B4: switching the ACME directory (production ↔ staging) changes the static config hash on every resolver → recreate banner', () => {
    const inst = master([d('DNS_WILDCARD')], [d('HTTP_PER_HOST')]);
    const prod = generateStaticConfig(inst as never, globalSettings as never);
    const staging = generateStaticConfig(inst as never, { ...globalSettings, acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' } as never);
    expect(hashText(JSON.stringify(prod))).not.toBe(hashText(JSON.stringify(staging)));
    const r = (staging as { certificatesResolvers: Resolvers }).certificatesResolvers;
    expect(r.letsencrypt.acme.caServer).toMatch(/acme-staging-v02/);
    expect(r['letsencrypt-http'].acme.caServer).toMatch(/acme-staging-v02/);
  });

  it('no ACME email → no resolver block (unchanged)', () => {
    expect(generateStaticConfig(master([d('HTTP_PER_HOST')]) as never, { ...globalSettings, acmeEmail: null } as never)).not.toHaveProperty('certificatesResolvers');
  });
});
