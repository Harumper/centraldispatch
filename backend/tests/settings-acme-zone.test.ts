// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 2 ACME — acmeDelegationZone on PUT /settings + enriched GET /settings/acme-status.
 * The zone must belong to the emission credential's OVH account; OVH being
 * unreachable degrades to a warning (settings still saved), never a 500/400.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const CRED = { id: '11111111-2222-4333-8444-555555555555', name: 'hub', provider: 'OVH', endpoint: 'ovh-eu', appKey: 'k', appSecret: 's', consumerKey: 'c' };
const listDomains = jest.fn<() => Promise<string[]>>();
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains } }));

let stored: Record<string, unknown> = { id: 'default', acmeCredentialId: CRED.id, acmeChallengeType: 'DNS', dnsProvider: 'OVH', acmeEmail: 'a@b.fr' };
const upsert = jest.fn(async (args: { update: Record<string, unknown> }) => { stored = { ...stored, ...args.update }; return stored; });
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: { upsert, findUnique: async () => stored, create: async () => stored },
  dnsCredential: { findUnique: async ({ where }: { where: { id: string } }) => (where.id === CRED.id ? CRED : null) },
  auditLog: { create: async () => ({}) },
  domain: { groupBy: async () => [{ certMode: 'DNS_WILDCARD', _count: { _all: 11 } }, { certMode: 'HTTP_PER_HOST', _count: { _all: 2 } }] },
} }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ refreshSettings: async () => stored }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const routes = (await import('../src/routes/settings.js')).default;
const { verifyDelegationZone } = await import('../src/services/acme/delegationZone.js');
const app = express();
app.use(express.json());
app.use('/settings', routes);

beforeEach(() => { listDomains.mockReset(); upsert.mockClear(); stored = { id: 'default', acmeCredentialId: CRED.id, acmeChallengeType: 'DNS', dnsProvider: 'OVH', acmeEmail: 'a@b.fr' }; });

describe('PUT /settings — acmeDelegationZone', () => {
  it('zone managed by the emission credential → saved (normalized), verification ok', async () => {
    listDomains.mockResolvedValue(['example.net', 'other.fr']);
    const res = await request(app).put('/settings').send({ acmeDelegationZone: 'Example.NET.' }).expect(200);
    expect(res.body.acmeDelegationZone).toBe('example.net');
    expect(res.body.zoneVerification).toEqual({ status: 'ok' });
    expect(upsert.mock.calls[0][0].update.acmeDelegationZone).toBe('example.net');
  });

  it('zone outside the account → 400 naming the credential and its zones, nothing saved', async () => {
    listDomains.mockResolvedValue(['example.net']);
    const res = await request(app).put('/settings').send({ acmeDelegationZone: 'delta.example.test' }).expect(400);
    expect(res.body.error).toMatch(/not managed by credential "hub"/);
    expect(res.body.error).toMatch(/example\.net/);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('OVH unreachable → 200, settings saved, warning "unverified" carried to the UI', async () => {
    listDomains.mockRejectedValue(new Error('ECONNRESET'));
    const res = await request(app).put('/settings').send({ acmeDelegationZone: 'example.net' }).expect(200);
    expect(res.body.zoneVerification).toEqual({ status: 'unverified', reason: 'ECONNRESET' });
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('OVH too slow → bounded timeout, saved with warning', async () => {
    const v = await verifyDelegationZone('example.net', () => new Promise(() => {}), 20);
    expect(v.status).toBe('unverified');
    if (v.status === 'unverified') expect(v.reason).toMatch(/20ms/);
  });

  it('no emission credential at all → 400 asking to select it first', async () => {
    stored = { ...stored, acmeCredentialId: null };
    const res = await request(app).put('/settings').send({ acmeDelegationZone: 'example.net' }).expect(400);
    expect(res.body.error).toMatch(/Select the OVH emission credential/);
  });

  it('malformed zone → 400 from the schema; empty string clears the zone', async () => {
    await request(app).put('/settings').send({ acmeDelegationZone: 'not a zone' }).expect(400);
    listDomains.mockResolvedValue([]);
    const res = await request(app).put('/settings').send({ acmeDelegationZone: '' }).expect(200);
    expect(upsert.mock.calls[0][0].update.acmeDelegationZone).toBeNull();
    expect(res.body.zoneVerification).toBeUndefined();
    expect(listDomains).not.toHaveBeenCalled();
  });
});

describe('A4 — DNS-01 emission follows the hub credential (no global radio)', () => {
  it('saving a hub credential selects DNS/OVH; clearing it falls back to HTTP', async () => {
    listDomains.mockResolvedValue(['example.net']);
    await request(app).put('/settings').send({ acmeCredentialId: CRED.id, acmeDelegationZone: 'example.net' }).expect(200);
    expect(upsert.mock.calls.at(-1)?.[0].update).toMatchObject({ acmeChallengeType: 'DNS', dnsProvider: 'OVH' });
    await request(app).put('/settings').send({ acmeCredentialId: null }).expect(200);
    expect(upsert.mock.calls.at(-1)?.[0].update).toMatchObject({ acmeChallengeType: 'HTTP', dnsProvider: null });
    await request(app).put('/settings').send({ dnsDelayBeforeCheck: 45 }).expect(200);
    expect(upsert.mock.calls.at(-1)?.[0].update).not.toHaveProperty('acmeChallengeType'); // untouched when the credential is not in the body
  });
});

describe('GET /settings/acme-status', () => {
  it('names the emission credential and the hub zone', async () => {
    stored = { ...stored, acmeDelegationZone: 'example.net' };
    const res = await request(app).get('/settings/acme-status').expect(200);
    expect(res.body).toMatchObject({ configured: true, challengeType: 'DNS', dnsProvider: 'OVH', credentialName: 'hub', credentialEndpoint: 'ovh-eu', acmeDelegationZone: 'example.net' });
  });
  it('Lot A1: exposes the DNS-01-configured state (hub credential + zone) and the per-mode domain counts', async () => {
    stored = { ...stored, acmeDelegationZone: 'example.net' };
    let res = await request(app).get('/settings/acme-status').expect(200);
    expect(res.body.dns01Configured).toBe(true);
    expect(res.body.certModes).toEqual({ DNS_WILDCARD: 11, HTTP_PER_HOST: 2 });
    stored = { ...stored, acmeDelegationZone: null };
    res = await request(app).get('/settings/acme-status').expect(200);
    expect(res.body.dns01Configured).toBe(false); // no hub zone → DNS-01 not usable
  });
});
