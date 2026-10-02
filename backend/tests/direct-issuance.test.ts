/**
 * Multi-provider L3 — direct issuance:
 *  - validateDirectIssuance: null = hub (ok); refused for HTTP_PER_HOST, internal domains, unknown or
 *    deactivated credentials; accepted for a public DNS_WILDCARD domain with an active credential;
 *  - matchZone / checkDirectZone: apex or sub-name of an account zone (longest match), clear
 *    warning when absent, degraded (not thrown) on a slow provider;
 *  - directCredentialIds: distinct ids of DNS_WILDCARD domains in scope (children included);
 *  - GET /domains/check-delegation?acmeCredentialId=… runs the zone check of the credential's
 *    provider instead of the CNAME delegation; the hub path is untouched.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { matchZone, checkDirectZone, validateDirectIssuance } from '../src/services/acme/directIssuance.js';
import { directCredentialIds } from '../src/services/traefik/extraCredentials.js';

const creds: Record<string, { id: string; name: string; isActive: boolean; provider: string; apiToken?: string }> = {
  cf: { id: 'cf', name: 'cf-main', isActive: true, provider: 'CLOUDFLARE', apiToken: 'enc' },
  ovh: { id: 'ovh', name: 'ovh-main', isActive: true, provider: 'OVH' },
  off: { id: 'off', name: 'old', isActive: false, provider: 'OVH' },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  dnsCredential: { findUnique: async ({ where }: { where: { id: string } }) => creds[where.id] ?? null, findMany: async () => [] },
  appSettings: { findUnique: async () => ({ id: 'default', acmeDelegationZone: 'hub.example', acmeCredentialId: 'ovh' }) },
} }));
jest.unstable_mockModule('../src/services/cloudflareService.js', () => ({ default: { listZones: async () => ['cf-zone.example', 'other.example'] } }));
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains: async () => ['hub.example', 'ovh-zone.example'] } }));
jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { isLocalDomain: () => false } }));
jest.unstable_mockModule('../src/services/acme/authoritativeResolver.js', () => ({ nodeResolverPort: () => ({ resolveCname: async () => [], resolveNs: async () => ['ns1.example'] }) }));
jest.unstable_mockModule('../src/services/acme/delegationCheck.js', () => ({ checkDelegation: async (name: string) => ({ name, local: false, hubZone: 'hub.example', managedByHub: false, expectedCname: `_acme-challenge.${name}`, foundCname: null, delegated: false, nameservers: [], warning: 'hub path' }) }));
jest.unstable_mockModule('../src/services/dns/blockerCheck.js', () => ({ checkBlocker: async () => ({ ok: true }) }));

describe('validateDirectIssuance', () => {
  const find = async (id: string) => creds[id] ?? null;
  it('null → hub delegation; refused for per-host / internal / unknown / inactive; ok for a public wildcard domain', async () => {
    expect(await validateDirectIssuance(null, { certMode: 'DNS_WILDCARD', isLocal: false }, { findCredential: find })).toEqual({ ok: true, acmeCredentialId: null });
    expect(await validateDirectIssuance('cf', { certMode: 'HTTP_PER_HOST', isLocal: false }, { findCredential: find })).toMatchObject({ ok: false, error: expect.stringContaining('HTTP_PER_HOST') });
    expect(await validateDirectIssuance('cf', { certMode: 'DNS_WILDCARD', isLocal: true }, { findCredential: find })).toMatchObject({ ok: false, error: expect.stringContaining('hub') });
    expect(await validateDirectIssuance('ghost', { certMode: 'DNS_WILDCARD', isLocal: false }, { findCredential: find })).toMatchObject({ ok: false, error: 'Unknown emission credential' });
    expect(await validateDirectIssuance('off', { certMode: 'DNS_WILDCARD', isLocal: false }, { findCredential: find })).toMatchObject({ ok: false, error: expect.stringContaining('deactivated') });
    expect(await validateDirectIssuance('cf', { certMode: 'DNS_WILDCARD', isLocal: false }, { findCredential: find })).toEqual({ ok: true, acmeCredentialId: 'cf' });
  });
});

describe('zone check', () => {
  it('matchZone: apex, sub-name, longest zone wins, trailing dot / case tolerated, none → null', () => {
    expect(matchZone('cf-zone.example', ['cf-zone.example'])).toBe('cf-zone.example');
    expect(matchZone('app.cf-zone.example', ['example', 'cf-zone.example.'])).toBe('cf-zone.example');
    expect(matchZone('CF-ZONE.EXAMPLE', ['cf-zone.example'])).toBe('cf-zone.example');
    expect(matchZone('notcf-zone.example', ['cf-zone.example'])).toBeNull();
    expect(matchZone('x.example', [])).toBeNull();
  });
  it('checkDirectZone: in account → ok; absent → explicit warning; provider timeout → degraded, not thrown', async () => {
    expect(await checkDirectZone('app.cf-zone.example', 'CLOUDFLARE', async () => ['cf-zone.example'])).toMatchObject({ mode: 'direct', provider: 'CLOUDFLARE', zone: 'cf-zone.example', inAccount: true, warning: null });
    const miss = await checkDirectZone('elsewhere.example', 'CLOUDFLARE', async () => ['cf-zone.example']);
    expect(miss).toMatchObject({ inAccount: false, zone: null });
    expect(miss.warning).toMatch(/No zone of this CLOUDFLARE account contains elsewhere.example/);
    const slow = await checkDirectZone('a.example', 'OVH', () => new Promise(() => {}), 20);
    expect(slow).toMatchObject({ inAccount: false, warning: expect.stringContaining('did not answer within 20ms') });
  });
});

describe('directCredentialIds', () => {
  it('distinct ids of DNS_WILDCARD domains in scope, children included; per-host and hub domains ignored', () => {
    expect(directCredentialIds({ domains: [{ certMode: 'DNS_WILDCARD', acmeCredentialId: 'cf' }, { certMode: 'DNS_WILDCARD', acmeCredentialId: null }, { certMode: 'HTTP_PER_HOST', acmeCredentialId: 'x' }], children: [{ domains: [{ acmeCredentialId: 'cf' }, { acmeCredentialId: 'ovh' }] }] })).toEqual(['cf', 'ovh']);
    expect(directCredentialIds({ domains: [] })).toEqual([]);
  });
});

describe('GET /domains/check-delegation', () => {
  it('with acmeCredentialId → zone check of that credential\'s provider; without → the hub delegation path; unknown credential → 400', async () => {
    const router = (await import('../src/routes/domains/delegation.js')).default;
    const app = express(); app.use('/domains', router);
    const cf = await request(app).get('/domains/check-delegation?name=app.cf-zone.example&acmeCredentialId=cf').expect(200);
    expect(cf.body).toMatchObject({ mode: 'direct', provider: 'CLOUDFLARE', zone: 'cf-zone.example', inAccount: true });
    const ovh = await request(app).get('/domains/check-delegation?name=foo.example&acmeCredentialId=ovh').expect(200);
    expect(ovh.body).toMatchObject({ mode: 'direct', provider: 'OVH', inAccount: false });
    const hub = await request(app).get('/domains/check-delegation?name=foo.example').expect(200);
    expect(hub.body).toMatchObject({ hubZone: 'hub.example', warning: 'hub path' });
    expect(hub.body.mode).toBeUndefined();
    await request(app).get('/domains/check-delegation?name=foo.example&acmeCredentialId=ghost').expect(400);
  });
});
