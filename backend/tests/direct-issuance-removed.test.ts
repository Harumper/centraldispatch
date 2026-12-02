// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D3 — « direct issuance » is removed: every domain issues through the hub credential. The check-delegation route
 * always takes the hub path — an `acmeCredentialId` query (a stale front) is ignored, never a provider zone check — and
 * the direct rule, its zone check and the extra-credentials collector are gone from the source.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import fs from 'node:fs';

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

describe('GET /domains/check-delegation', () => {
  it('always the hub delegation path — an acmeCredentialId query is ignored (no provider zone check, never a 400)', async () => {
    const router = (await import('../src/routes/domains/delegation.js')).default;
    const app = express(); app.use('/domains', router);
    for (const q of ['', '&acmeCredentialId=cf', '&acmeCredentialId=ghost']) {
      const r = await request(app).get(`/domains/check-delegation?name=foo.example${q}`).expect(200);
      expect(r.body).toMatchObject({ hubZone: 'hub.example', warning: 'hub path' });
      expect(r.body.mode).toBeUndefined();
    }
  });
});

describe('the direct issuance code is gone', () => {
  it('no direct rule, zone check nor extra-credentials collector left in the source', () => {
    for (const f of ['services/acme/directIssuance.ts', 'services/traefik/extraCredentials.ts']) expect(fs.existsSync(new URL(`../src/${f}`, import.meta.url))).toBe(false);
  });
});
