// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle (lot 1) — ZERO impact on the Master: with the issuer flag off (the default)
 * no renewal job is scheduled; with it on, only the renewal job appears. The Master's static
 * config keeps its ACME resolvers either way (the socle runs BESIDE it in lot 1).
 */
import { describe, it, expect, jest, afterEach } from '@jest/globals';

const scheduled: string[] = [];
jest.unstable_mockModule('node-cron', () => ({ default: { schedule: (expr: string) => { scheduled.push(expr); return { stop: () => {} }; } } }));
const { applyCertRenewalSchedule, isCertRenewalScheduled, stopCertRenewal, CERT_RENEWAL_CRON, CERT_MISSING_CRON } = await import('../src/services/scheduler/certRenewalTask.js');
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test' }));
const { generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js');

const settings = { acmeEmail: 'ops@example.test', acmeServer: 'https://acme-v02.api.letsencrypt.org/directory', acmeChallengeType: 'DNS', dnsProvider: 'OVH', dnsDelayBeforeCheck: 30, dnsResolvers: ['1.1.1.1:53'] };
const master = {
  id: 'm', name: 'master', role: 'MASTER', parentId: null, containerName: 'traefik-master', dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443,
  dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, config: null, domains: [{ certMode: 'DNS_WILDCARD' }, { certMode: 'HTTP_PER_HOST' }], children: [],
  entryPoints: [{ name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', proxyProtocol: false, forwardedHeaders: true, certResolver: 'letsencrypt' }],
};
const staticYaml = () => JSON.stringify(generateStaticConfig(master as never, settings as never));

afterEach(() => { stopCertRenewal(); scheduled.length = 0; delete process.env.EXP02_WILDCARD_ISSUER; });

describe('the socle beside the Master', () => {
  it('flag off (default) → nothing scheduled', () => {
    expect(applyCertRenewalSchedule()).toBe(false);
    expect([scheduled, isCertRenewalScheduled()]).toEqual([[], false]);
  });
  it('flag on → the daily renewal job, and the missing-certificates job (it acts in files mode only)', () => {
    process.env.EXP02_WILDCARD_ISSUER = '1';
    expect(applyCertRenewalSchedule()).toBe(true);
    expect([...scheduled].sort()).toEqual([CERT_RENEWAL_CRON, CERT_MISSING_CRON].sort());
  });
  it('the Master\'s static config is byte-identical with the issuer on or off, and still declares its own ACME resolvers', () => {
    const off = staticYaml();
    process.env.EXP02_WILDCARD_ISSUER = '1';
    process.env.CERTS_ACME_DIRECTORY = 'production';
    try {
      expect(staticYaml()).toBe(off);
    } finally { delete process.env.CERTS_ACME_DIRECTORY; }
    const resolvers = (JSON.parse(off) as { certificatesResolvers: Record<string, { acme: { storage: string } }> }).certificatesResolvers;
    expect(Object.keys(resolvers).sort()).toEqual(['letsencrypt', 'letsencrypt-http']);
    expect(resolvers.letsencrypt.acme.storage).toBe('/letsencrypt/acme.json');
  });
});
