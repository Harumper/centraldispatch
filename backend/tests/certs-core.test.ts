/**
 * Certificate socle (lot 1) — the pure parts: name sets, where a DNS-01 TXT goes (direct / hub /
 * CNAME delegation), the issuance ORDER (locate everything before writing, cleanup on success
 * and failure, bounded propagation), the ACME directory gate (production only on the literal),
 * and the plan derived from the CD domains.
 */
import { describe, it, expect, jest } from '@jest/globals';
import { normalizeNames, nameKeyOf, baseDomainOf, challengeRecordOf, CertNameError } from '../src/services/certSocle/certNames.js';
import { locateTxtTarget, zoneHolding, NoDnsPathError, type LocateDeps } from '../src/services/certSocle/challengeTarget.js';
import { issueCertificate, type Dns01Port, type AcmeOrderPort, type Http01Port, type TxtTarget } from '../src/services/certSocle/issuer.js';
import { acmeDirectory, issuerEnabled, LETSENCRYPT_STAGING, LETSENCRYPT_PRODUCTION } from '../src/services/certSocle/certDirectory.js';
import { planFromDomains } from '../src/services/certSocle/certPlanner.js';

describe('name sets', () => {
  it('normalized: lower-case, no trailing dot, de-duplicated, sorted — same set, same key', () => {
    expect(normalizeNames(['B.example.test.', '*.b.example.test', 'b.example.test'])).toEqual(['*.b.example.test', 'b.example.test']);
    expect(nameKeyOf(['b.example.test', '*.b.example.test'])).toBe(nameKeyOf(['*.B.example.test', 'b.example.test.']));
  });
  it('refuses empty sets, bad names, wildcards not in first position, more than 100 names', () => {
    expect(() => normalizeNames([])).toThrow(CertNameError);
    for (const bad of ['a..b', 'a.*.b', '-a.b', 'localhost', 'a b.c']) expect(() => normalizeNames([bad])).toThrow(CertNameError);
    expect(() => normalizeNames(Array.from({ length: 101 }, (_, i) => `h${i}.example.test`))).toThrow(/100/);
  });
  it('the challenge record and the accounting domain', () => {
    expect(challengeRecordOf('*.a.example.test')).toBe('_acme-challenge.a.example.test');
    expect(baseDomainOf(['www.shop.example.test'], ['example.test', 'shop.example.test'])).toBe('shop.example.test');
    expect(baseDomainOf(['x.unknown.org'], ['example.test'])).toBe('unknown.org');
  });
});

describe('where a DNS-01 TXT goes', () => {
  const deps = (o: Partial<LocateDeps> = {}): LocateDeps => ({
    domainFor: async (n) => (n.endsWith('direct.fr') ? { name: 'direct.fr', acmeCredentialId: 'cf-1' } : null),
    hubCredentialId: 'ovh-hub',
    zonesOf: async (id) => (id === 'ovh-hub' ? ['example.test', 'hub.example.test'] : ['direct.fr']),
    cnameOf: async (fqdn) => (fqdn === '_acme-challenge.foreign.org' ? '_acme-challenge.hub.example.test.' : null),
    ...o,
  });
  it('most specific zone wins', () => {
    expect(zoneHolding('_acme-challenge.a.hub.example.test', ['example.test', 'hub.example.test'])).toBe('hub.example.test');
    expect(zoneHolding('x.other.org', ['example.test'])).toBeNull();
  });
  it('direct (the domain\'s own credential), hub (a hub zone), delegation (written AT the CNAME target)', async () => {
    expect(await locateTxtTarget('*.shop.direct.fr', deps())).toEqual({ record: '_acme-challenge.shop.direct.fr', fqdn: '_acme-challenge.shop.direct.fr', zone: 'direct.fr', credentialId: 'cf-1', via: 'direct' });
    expect(await locateTxtTarget('app.example.test', deps())).toMatchObject({ fqdn: '_acme-challenge.app.example.test', zone: 'example.test', credentialId: 'ovh-hub', via: 'hub' });
    expect(await locateTxtTarget('foreign.org', deps())).toEqual({ record: '_acme-challenge.foreign.org', fqdn: '_acme-challenge.hub.example.test', zone: 'hub.example.test', credentialId: 'ovh-hub', via: 'delegation' });
  });
  it('lot A — a CNAME on _acme-challenge is followed FIRST: the source zone in the hub account (the prod case) → written AT the shared target, never next to the CNAME', async () => {
    // _acme-challenge.epsilon.example.test CNAME _acme-challenge.example.net — both zones in the same OVH account
    const prod = deps({ zonesOf: async () => ['epsilon.example.test', 'chi.example.test', 'example.net'], cnameOf: async (f) => (f.startsWith('_acme-challenge.') && f !== '_acme-challenge.example.net' ? '_acme-challenge.example.net.' : null) });
    for (const name of ['*.epsilon.example.test', 'epsilon.example.test', '*.chi.example.test']) {
      expect(await locateTxtTarget(name, prod)).toMatchObject({ fqdn: '_acme-challenge.example.net', zone: 'example.net', credentialId: 'ovh-hub', via: 'delegation' });
    }
    expect((await locateTxtTarget('*.epsilon.example.test', prod)).record).toBe('_acme-challenge.epsilon.example.test');
  });
  it('lot A2 — a CNAME to a NON-delegation name (a zone wildcard * CNAME www) is NOT followed: the specific _acme-challenge.<name> is written (it masks the wildcard), never www', async () => {
    // example.net: `* CNAME www.example.net` swallows _acme-challenge.gitlab.example.net; _acme-challenge.example.net holds a TXT
    const zone = deps({ zonesOf: async () => ['example.net', 'epsilon.example.test'], cnameOf: async (f) => (f === '_acme-challenge.epsilon.example.test' ? '_acme-challenge.example.net.' : f.endsWith('.example.net') && f !== '_acme-challenge.example.net' ? 'www.example.net.' : null) });
    for (const sub of ['gitlab', 'phd', 'api.phd', 'jdr', 'recette']) {
      expect(await locateTxtTarget(`*.${sub}.example.net`, zone)).toEqual({ record: `_acme-challenge.${sub}.example.net`, fqdn: `_acme-challenge.${sub}.example.net`, zone: 'example.net', credentialId: 'ovh-hub', via: 'hub' });
    }
    expect(await locateTxtTarget('*.example.net', zone)).toMatchObject({ fqdn: '_acme-challenge.example.net', via: 'hub' });
    expect(await locateTxtTarget('*.epsilon.example.test', zone)).toMatchObject({ fqdn: '_acme-challenge.example.net', via: 'delegation' }); // a real delegation, unchanged
  });
  it('lot A2 — a delegation chain is followed while each hop is _acme-challenge.*; a hop that leaves it is a clear error (a TXT cannot sit on a CNAME)', async () => {
    const chain = (last: string | null) => deps({ zonesOf: async () => ['hub.example.test', 'example.test'], cnameOf: async (f) => ({ '_acme-challenge.a.org': '_acme-challenge.relay.example.test', '_acme-challenge.relay.example.test': last } as Record<string, string | null>)[f] ?? null });
    expect(await locateTxtTarget('a.org', chain('_acme-challenge.hub.example.test'))).toMatchObject({ fqdn: '_acme-challenge.hub.example.test', zone: 'hub.example.test', via: 'delegation' });
    expect(await locateTxtTarget('a.org', chain(null))).toMatchObject({ fqdn: '_acme-challenge.relay.example.test', via: 'delegation' });
    await expect(locateTxtTarget('a.org', chain('www.example.test'))).rejects.toThrow(/itself a CNAME to www\.example\.test \(not a delegation endpoint\)/);
  });
  it('lot A — a domain with its OWN credential and a CNAME: its target in its zones → the direct credential; else in the hub → the hub; else a clear error', async () => {
    const own = deps({ zonesOf: async (id) => (id === 'cf-1' ? ['direct.fr', 'acme-direct.fr'] : ['example.test', 'hub.example.test']), cnameOf: async (f) => (f === '_acme-challenge.shop.direct.fr' ? '_acme-challenge.acme-direct.fr' : null) });
    expect(await locateTxtTarget('*.shop.direct.fr', own)).toEqual({ record: '_acme-challenge.shop.direct.fr', fqdn: '_acme-challenge.acme-direct.fr', zone: 'acme-direct.fr', credentialId: 'cf-1', via: 'delegation' });
    const toHub = deps({ cnameOf: async (f) => (f === '_acme-challenge.shop.direct.fr' ? '_acme-challenge.hub.example.test' : null) });
    expect(await locateTxtTarget('shop.direct.fr', toHub)).toMatchObject({ fqdn: '_acme-challenge.hub.example.test', credentialId: 'ovh-hub', via: 'delegation' });
    await expect(locateTxtTarget('shop.direct.fr', deps({ cnameOf: async (f) => (f === '_acme-challenge.shop.direct.fr' ? '_acme-challenge.elsewhere.net' : null) }))).rejects.toThrow(/outside every zone of the domain's own and the hub credentials/);
  });
  it('no DNS-01 path → a clear error (no credential, not delegated, delegated outside the hub)', async () => {
    await expect(locateTxtTarget('a.example.test', deps({ hubCredentialId: null }))).rejects.toThrow(NoDnsPathError);
    await expect(locateTxtTarget('nope.org', deps())).rejects.toThrow(/not delegated by CNAME/);
    await expect(locateTxtTarget('x.org', deps({ cnameOf: async (f) => (f === '_acme-challenge.x.org' ? '_acme-challenge.elsewhere.net' : null) }))).rejects.toThrow(/outside every zone/);
    await expect(locateTxtTarget('x.org', deps({ cnameOf: async (f) => (f === '_acme-challenge.x.org' ? '_acme-challenge.y.org' : '_acme-challenge.x.org') }))).rejects.toThrow(/CNAME loop/); // lot A2
  });
});

const target = (fqdn: string): TxtTarget => ({ record: fqdn, fqdn, zone: 'example.test', credentialId: 'c', via: 'hub' });
function fakes(o: { locate?: (id: string) => Promise<TxtTarget>; finalizeFails?: boolean; neverPropagates?: boolean } = {}) {
  const calls: string[] = [];
  const published = new Set<string>();
  const acme: AcmeOrderPort = {
    prepare: async (names, type) => { calls.push(`prepare ${type}`); return names.map((n, i) => ({ identifier: n, type, token: `tok${i}xxxxxxxxxxxxxxxx`, keyAuthorization: `ka-${n}` })); },
    finalize: async () => { calls.push('finalize'); if (o.finalizeFails) throw new Error('urn:acme:error:unauthorized'); return { certificate: 'CERT', privateKey: 'KEY' }; },
  };
  const dns: Dns01Port = {
    locate: o.locate ?? (async (id) => target(challengeRecordOf(id))),
    publish: async (t, v) => { calls.push(`publish ${t.fqdn}`); published.add(v); },
    cleanupAll: async () => { calls.push('cleanup'); published.clear(); },
    valuesPerNameserver: async () => (o.neverPropagates ? [[], []] : [[...published], [...published]]),
  };
  const http: Http01Port = { put: async (t) => { calls.push(`put ${t}`); }, remove: async (t) => { calls.push(`remove ${t}`); } };
  return { calls, acme, dns, http };
}

describe('issuance order', () => {
  it('DNS-01: locate ALL → drain orphans → publish → propagated → finalize → cleanup', async () => {
    const f = fakes();
    expect(await issueCertificate({ acme: f.acme, dns: f.dns }, { names: ['*.a.example.test', 'a.example.test'], challenge: 'dns-01' })).toEqual({ certificate: 'CERT', privateKey: 'KEY' });
    expect(f.calls).toEqual(['prepare dns-01', 'cleanup', 'publish _acme-challenge.a.example.test', 'publish _acme-challenge.a.example.test', 'finalize', 'cleanup']);
  });
  it('a name without DNS-01 path fails BEFORE anything is written', async () => {
    const f = fakes({ locate: async (id) => { if (id === 'b.org') throw new NoDnsPathError('b.org: no path'); return target(challengeRecordOf(id)); } });
    await expect(issueCertificate({ acme: f.acme, dns: f.dns }, { names: ['a.example.test', 'b.org'], challenge: 'dns-01' })).rejects.toThrow('b.org: no path');
    expect(f.calls.filter((c) => c.startsWith('publish'))).toEqual([]);
  });
  it('a refused validation still cleans every TXT up', async () => {
    const f = fakes({ finalizeFails: true });
    await expect(issueCertificate({ acme: f.acme, dns: f.dns }, { names: ['a.example.test'], challenge: 'dns-01' })).rejects.toThrow(/unauthorized/);
    expect(f.calls.at(-1)).toBe('cleanup');
  });
  it('propagation is bounded: times out naming the record, then cleans up (no real waiting)', async () => {
    const f = fakes({ neverPropagates: true });
    const sleep = jest.fn(async () => {});
    await expect(issueCertificate({ acme: f.acme, dns: f.dns, sleep }, { names: ['a.example.test'], challenge: 'dns-01', pollTimeoutMs: 0 })).rejects.toThrow(/not propagated.*_acme-challenge\.a\.example\.test/);
    expect(f.calls).not.toContain('finalize');
    expect(f.calls.at(-1)).toBe('cleanup');
  });
  it('authorizations the server REUSES (already valid: no challenge) → nothing published, still finalized', async () => {
    const f = fakes();
    f.acme.prepare = async () => [];
    expect(await issueCertificate({ acme: f.acme, dns: f.dns }, { names: ['a.example.test'], challenge: 'dns-01' })).toEqual({ certificate: 'CERT', privateKey: 'KEY' });
    expect(f.calls.filter((c) => c.startsWith('publish'))).toEqual([]);
    expect(f.calls).toContain('finalize');
  });
  it('HTTP-01: every token served, then removed — also on failure', async () => {
    const ok = fakes();
    await issueCertificate({ acme: ok.acme, http: ok.http }, { names: ['a.example.test', 'b.example.test'], challenge: 'http-01' });
    expect(ok.calls).toEqual(['prepare http-01', 'put tok0xxxxxxxxxxxxxxxx', 'put tok1xxxxxxxxxxxxxxxx', 'finalize', 'remove tok0xxxxxxxxxxxxxxxx', 'remove tok1xxxxxxxxxxxxxxxx']);
    const ko = fakes({ finalizeFails: true });
    await expect(issueCertificate({ acme: ko.acme, http: ko.http }, { names: ['a.example.test'], challenge: 'http-01' })).rejects.toThrow();
    expect(ko.calls.at(-1)).toBe('remove tok0xxxxxxxxxxxxxxxx');
  });
});

describe('the gates', () => {
  it('off by default; staging by default; production ONLY on the literal; an https URL for a private CA / Pebble', () => {
    expect(issuerEnabled({})).toBe(false);
    expect(issuerEnabled({ EXP02_WILDCARD_ISSUER: '1' })).toBe(true);
    expect(acmeDirectory({})).toBe(LETSENCRYPT_STAGING);
    expect(acmeDirectory({ CERTS_ACME_DIRECTORY: 'staging' })).toBe(LETSENCRYPT_STAGING);
    expect(acmeDirectory({ CERTS_ACME_DIRECTORY: 'production' })).toBe(LETSENCRYPT_PRODUCTION);
    expect(acmeDirectory({ CERTS_ACME_DIRECTORY: 'https://pebble:14000/dir' })).toBe('https://pebble:14000/dir');
    for (const typo of ['prod', 'Production', 'http://acme.test/dir']) expect(() => acmeDirectory({ CERTS_ACME_DIRECTORY: typo })).toThrow();
  });
});

describe('the plan from the CD domains', () => {
  it('DNS_WILDCARD → name + *.name over DNS-01; HTTP_PER_HOST → its enabled hosts over HTTP-01; local suffixes skipped', () => {
    const plan = planFromDomains([
      { name: 'shop.example.test', certMode: 'DNS_WILDCARD', routes: [] },
      { name: 'status.example.test', certMode: 'HTTP_PER_HOST', routes: [{ subdomain: '@', enabled: true }, { subdomain: 'api', enabled: true }, { subdomain: 'old', enabled: false }] },
      { name: 'nas.lan', certMode: 'DNS_WILDCARD', routes: [] },
      { name: 'empty.example.test', certMode: 'HTTP_PER_HOST', routes: [] },
    ], (n) => n.endsWith('.lan'));
    expect(plan).toEqual([
      { names: ['*.shop.example.test', 'shop.example.test'], challenge: 'DNS01' },
      { names: ['api.status.example.test', 'status.example.test'], challenge: 'HTTP01' },
    ]);
  });
  it('lot C1: the names Traefik serves — apex always, never a wildcard route over HTTP-01, wildcardSans in the DNS-01 set', () => {
    const plan = planFromDomains([
      { name: 'web.example.test', certMode: 'HTTP_PER_HOST', routes: [{ subdomain: 'app', enabled: true }, { subdomain: '*', enabled: true }, { subdomain: '*.api', enabled: true }] },
      { name: 'lab.example.test', certMode: 'DNS_WILDCARD', wildcardSans: ['*.phd.lab.example.test'], routes: [] },
    ], () => false);
    expect(plan).toEqual([
      { names: ['app.web.example.test', 'web.example.test'], challenge: 'HTTP01' }, // no `*.web…` (HTTP-01 cannot validate it: endless failures before)
      { names: ['*.lab.example.test', '*.phd.lab.example.test', 'lab.example.test'], challenge: 'DNS01' },
    ]);
  });
});

describe('lot A — OVH errors are readable', () => {
  it('an { error, message } object → its message; an Error → its message; anything else → JSON, never « [object Object] »', async () => {
    const { ovhErrorText } = await import('../src/services/ovhService.js');
    expect(ovhErrorText({ error: 400, message: '_acme-challenge.epsilon.example.test: CNAME and other data' })).toBe('_acme-challenge.epsilon.example.test: CNAME and other data');
    expect(ovhErrorText(new Error('boom'))).toBe('boom');
    expect(ovhErrorText({ error: 500 })).toBe('{"error":500}');
  });
});
