// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2-séc (core parts):
 *  - the socle's own delegation to `_acme-challenge.<hub zone>` works; lot D2: the brokered variant is gone — a
 *    CNAME to a 32-hex label (a former broker target) is no delegation endpoint, never followed;
 *  - the most specific domain: `api.x` (another CD domain) is never `x`'s — a Dispatcher terminating
 *    `x` never gets `api.x`'s key; a wildcard covering a foreign domain belongs to no one's scope;
 *  - a reported chain must lead to a trusted CA (self-signed, unanchored, broken → refused);
 *  - SNI passthrough: names validated + lower-cased, custom.yml hosts carved out;
 *  - the compose structure (file on disk, preview) carries variable NAMES only.
 */
import { describe, it, expect, jest } from '@jest/globals';
import { X509Certificate } from 'node:crypto';
import { testRoot, testLeaf, selfSignedLeaf } from './helpers/testChain.js';

jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test', getSettings: async () => ({}), onSettingsChange: () => {} }));
const { locateTxtTarget, NoDnsPathError } = await import('../src/services/certSocle/challengeTarget.js');
const { belongsTo, mostSpecificDomain } = await import('../src/services/certSocle/domainOwnership.js');
const { dispatcherScope } = await import('../src/services/traefik/dispatcherTls/dispatcherCerts.js');
const { verifyChain, UntrustedChainError } = await import('../src/services/certSocle/chainTrust.js');
const { safeHostName, customConfigHosts, hostRule, emitPassthroughDomain } = await import('../src/services/traefik/dispatcherTls/masterPassthrough.js');
const { generateDockerCompose } = await import('../src/services/traefik/composeGenerator.js');
const { encrypt } = await import('../src/utils/encryption.js');

const HUB = ['hub.net', 'victim.com'];
const deps = (cname: Record<string, string>) => ({
  domainFor: async () => null, hubCredentialId: 'hub', zonesOf: async () => HUB,
  cnameOf: async (fqdn: string) => cname[fqdn] ?? null,
});

describe('lot C2 — delegation endpoints (lot D2: no brokered variant any more)', () => {
  it('a CNAME to a 32-hex label (a former broker target) is no delegation endpoint: never followed — outside the hub zones, refused', async () => {
    const t = `${'a'.repeat(32)}.hub.net`;
    await expect(locateTxtTarget('client.org', deps({ '_acme-challenge.client.org': t }))).rejects.toThrow(NoDnsPathError);
    await expect(locateTxtTarget('client.org', deps({ '_acme-challenge.client.org': t }))).rejects.toThrow(/not in a zone of the hub credential/);
  });
  it('the socle\'s OWN delegation (use case 2) is untouched: CNAME to _acme-challenge.<hub zone> still works', async () => {
    expect(await locateTxtTarget('mine.org', deps({ '_acme-challenge.mine.org': '_acme-challenge.hub.net' }))).toMatchObject({ fqdn: '_acme-challenge.hub.net', via: 'delegation' });
  });
});

describe('lot C2 — nested domains: the most specific one', () => {
  const all = ['x.com', 'api.x.com', 'other.org'];
  it('api.x is its own domain, not x\'s; deeper names follow their most specific domain', () => {
    expect([mostSpecificDomain('a.api.x.com', all), mostSpecificDomain('www.x.com', all)]).toEqual(['api.x.com', 'x.com']);
    expect([belongsTo('api.x.com', ['x.com'], all), belongsTo('a.api.x.com', ['x.com'], all), belongsTo('www.x.com', ['x.com'], all)]).toEqual([false, false, true]);
  });
  it('a wildcard also covering a foreign domain belongs to no one\'s scope; with both domains it does', () => {
    expect([belongsTo('*.x.com', ['x.com'], all), belongsTo('*.x.com', ['x.com', 'api.x.com'], all), belongsTo('*.other.org', ['other.org'], all)]).toEqual([false, true, true]);
  });
  it('the Dispatcher terminating x.com never gets the certificate (the KEY) of api.x.com, nor *.x.com while api.x.com is foreign', () => {
    const scope = dispatcherScope({ role: 'DISPATCHER', parentId: 'm', containerName: 'traefik-x', domains: [{ name: 'x.com', tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' }] } as never, all);
    expect([scope.select!(['www.x.com']), scope.select!(['api.x.com']), scope.select!(['x.com', '*.x.com'])]).toEqual([true, false, false]);
  });
});

describe('lot C2 — a reported chain must lead to a trusted CA', () => {
  it('signed by a trusted root → accepted; self-signed, an unknown root, a broken chain → refused', async () => {
    const root = await testRoot(); const leaf = await testLeaf(root, ['shop.example.com']);
    const anchors = [new X509Certificate(root.pem)];
    expect(() => verifyChain(leaf.chainPem, new Date(), anchors)).not.toThrow();
    expect(() => verifyChain(leaf.pem, new Date(), anchors)).not.toThrow(); // leaf alone, its issuer trusted
    expect(() => verifyChain(leaf.chainPem, new Date(), [])).toThrow(/trusted CA/);
    const selfSigned = await selfSignedLeaf(['shop.example.com']);
    expect(() => verifyChain(selfSigned, new Date(), anchors)).toThrow(/self-signed/);
    const other = await testRoot('CN=Other Root');
    expect(() => verifyChain(`${leaf.pem}\n${other.pem}`, new Date(), [new X509Certificate(other.pem)])).toThrow(UntrustedChainError);
  });
});

describe('lot C2 — SNI passthrough', () => {
  it('names validated and lower-cased; a regex metacharacter never reaches a rule', () => {
    expect([safeHostName(' Shop.Example.COM. '), safeHostName('x.com|.*'), safeHostName('a`) || HostSNI(`b')]).toEqual(['shop.example.com', null, null]);
    expect(hostRule('HostSNI', 'x.com', ['X.com|.*', 'API.X.COM'])).toBe('(HostSNI(`x.com`) || HostSNIRegexp(`^[a-z0-9.-]+[.]x[.]com$`)) && !(HostSNI(`api.x.com`) || HostSNIRegexp(`^[a-z0-9.-]+[.]api[.]x[.]com$`))');
    const config = { tcp: { routers: {}, services: {} }, http: { routers: {}, services: {} } } as never as { tcp: { routers: Record<string, unknown> } };
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    emitPassthroughDomain(config as never, { name: 'x.com|.*' }, { containerName: 'traefik-x' }, { childServiceName: 's', httpEntryPoints: [], httpsEntryPoints: [] });
    expect(config.tcp.routers).toEqual({});
    err.mockRestore();
  });
  it('the hosts custom.yml routes are carved out of the passthrough', () => {
    const custom = 'http:\n  routers:\n    legacy:\n      rule: "Host(`legacy.x.com`) || Host(`Old.X.com`)"\n      service: s\ntcp:\n  routers:\n    db:\n      rule: "HostSNI(`db.x.com`)"\n      service: d\n';
    expect(customConfigHosts(custom).sort()).toEqual(['db.x.com', 'legacy.x.com', 'old.x.com']);
    expect(customConfigHosts('not: [valid')).toEqual([]);
    const rule = hostRule('HostSNI', 'x.com', customConfigHosts(custom));
    for (const h of ['legacy', 'old', 'db']) expect(rule).toContain(`!(HostSNI(\`${h}.x.com\`)`);
  });
});

describe('lot C2 — no secret in the compose structure', () => {
  it('the file on disk and the preview list the variable names, never their values', async () => {
    const inst = { id: 'x', name: 'x', role: 'MASTER', parentId: null, containerName: 'traefik-x', httpPort: 80, httpsPort: 443, entryPoints: [{ name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', certResolver: 'letsencrypt' }], domains: [{ certMode: 'DNS_WILDCARD' }], children: [] };
    const ctx = { globalSettings: { acmeChallengeType: 'DNS', dnsProvider: 'OVH' }, ovhCredential: { id: 'k', provider: 'OVH', endpoint: 'ovh-eu', appKey: encrypt('APPKEY'), appSecret: encrypt('TOPSECRET'), consumerKey: encrypt('CK') }, dispatcherEnv: ['HTTPREQ_PASSWORD=BROKERSECRET'] };
    const env = (await generateDockerCompose(inst as never, '/cfg', ctx as never)).services['traefik-x'].environment ?? [];
    expect(env).toEqual(expect.arrayContaining(['OVH_APPLICATION_SECRET', 'HTTPREQ_PASSWORD'])); // the credentials ARE injected — by name only
    expect(JSON.stringify(env)).not.toMatch(/TOPSECRET|BROKERSECRET|APPKEY|=/);
  });
});
