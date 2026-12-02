// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — cross-generator INVARIANT: for the SAME instance object,
 *   "staticConfigGenerator emits a certResolver"  ===  "composeGenerator injects OVH_*"
 *   ===  isAcmeEmitter(instance).
 *
 * This is the assertion of the whole chantier: the root cause was that emission
 * and injection used two different criteria. This test pins them to the single
 * predicate on real generator output, so a future divergence fails CI.
 *
 * Mocks: resolveTraefikImage (avoids Docker/DB) and decrypt (avoids ENCRYPTION_KEY
 * + real ciphertext — we only assert the PRESENCE of OVH_ keys, not their value).
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';
import { isAcmeEmitter } from '../src/services/traefik/acmeEmitter.js';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  resolveTraefikImage: async () => 'traefik:test',
}));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({
  decrypt: (v: string | null | undefined) => v ?? null,
  encrypt: (v: string | null | undefined) => v ?? null,
}));

type Gen = typeof import('../src/services/traefik/composeGenerator.js').generateDockerCompose;
type Static = typeof import('../src/services/traefik/staticConfigGenerator.js').generateStaticConfig;
let generateDockerCompose: Gen; let buildDnsEnvVars: typeof import('../src/services/traefik/composeGenerator.js').buildDnsEnvVars;
let generateStaticConfig: Static;

beforeAll(async () => {
  ({ generateDockerCompose, buildDnsEnvVars } = await import('../src/services/traefik/composeGenerator.js'));
  ({ generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js'));
});

// Globals that make emission == isAcmeEmitter (acmeEmail present) and
// injection == isAcmeEmitter (DNS challenge + OVH credential present).
const globalSettings = {
  acmeEmail: 'ops@example.com',
  acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory',
  acmeChallengeType: 'DNS',
  dnsProvider: 'OVH',
  dnsDelayBeforeCheck: 30,
  dnsResolvers: ['1.1.1.1:53'],
};
const credentialContext = {
  globalSettings,
  ovhCredential: { endpoint: 'ovh-eu', appKey: 'k', appSecret: 's', consumerKey: 'c' },
};

const ep = (routingMode: string, certResolver: string | null) => ({
  name: routingMode === 'HTTP' ? 'web' : 'websecure', port: routingMode === 'HTTP' ? 80 : 443,
  transport: 'TCP', routingMode, proxyProtocol: false, forwardedHeaders: true, certResolver,
});

const fixtures = [
  { label: 'MASTER', role: 'MASTER', parentId: null, entryPoints: [] as ReturnType<typeof ep>[] },
  { label: 'internal DISPATCHER (parent) even with HTTPS+resolver', role: 'DISPATCHER', parentId: 'm1', entryPoints: [ep('HTTPS', 'letsencrypt')] },
  { label: 'standalone DISPATCHER + HTTPS+resolver', role: 'DISPATCHER', parentId: null, entryPoints: [ep('HTTPS', 'letsencrypt')] },
  { label: 'standalone DISPATCHER, HTTP only', role: 'DISPATCHER', parentId: null, entryPoints: [ep('HTTP', null)] },
];

function emitsCertResolver(f: (typeof fixtures)[number]): boolean {
  const inst = {
    name: 'x', role: f.role, parentId: f.parentId, dashboardPort: null, metricsPort: null,
    httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false,
    dockerNetwork: null, entryPoints: f.entryPoints, config: null,
  };
  const cfg = generateStaticConfig(inst as never, globalSettings as never) as { certificatesResolvers?: unknown };
  return !!cfg.certificatesResolvers;
}

async function injectsOvh(f: (typeof fixtures)[number]): Promise<boolean> {
  const inst = {
    id: 'x', name: 'x', role: f.role, parentId: f.parentId, containerName: 'traefik-x',
    httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: null,
    dockerEnabled: false, dockerNetwork: null, config: null, entryPoints: f.entryPoints,
  };
  const c = await generateDockerCompose(inst as never, '/cfg', credentialContext as never);
  const env = buildDnsEnvVars(credentialContext as never, inst as never); // what the container is created with (lot C2: the compose file carries names only)
  expect((c.services['traefik-x'].environment ?? []).every((e) => !e.includes('='))).toBe(true);
  return env.some(e => e.startsWith('OVH_APPLICATION_KEY='));
}

describe('EXP02-ACME — injection === emission === isAcmeEmitter (same object)', () => {
  for (const f of fixtures) {
    it(`${f.label}`, async () => {
      const predicate = isAcmeEmitter(f as never);
      expect(emitsCertResolver(f)).toBe(predicate);       // staticConfigGenerator side
      expect(await injectsOvh(f)).toBe(predicate);         // composeGenerator side
    });
  }

  it('internal dispatcher: NO certResolver AND NO OVH_* (the EXP-02 fix)', async () => {
    const f = fixtures[1];
    expect(isAcmeEmitter(f as never)).toBe(false);
    expect(emitsCertResolver(f)).toBe(false);
    expect(await injectsOvh(f)).toBe(false);
  });
});
