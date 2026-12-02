// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L1 — DnsCredential: Zod per provider (OVH needs its 3 keys, Cloudflare its scoped
 * token, foreign fields rejected, legacy body = OVH), routes (create encrypts and never returns a
 * secret, update refuses another provider's fields, test/zones dispatch per provider), the
 * Cloudflare service (token verify, zone listing, token never in messages), and the snapshot
 * restorer carrying the provider + Cloudflare fields.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-encryption-key-for-dns-credentials-l1';

type Row = Record<string, unknown>;
const rows = new Map<string, Row>();
const fakePrisma = {
  dnsCredential: {
    findMany: async ({ select }: { select?: Record<string, boolean> } = {}) => [...rows.values()].map(r => pick(r, select)),
    findUnique: async ({ where }: { where: { id?: string; name?: string } }) => [...rows.values()].find(r => r.id === where.id || (where.name && r.name === where.name)) ?? null,
    create: async ({ data, select }: { data: Row; select?: Record<string, boolean> }) => { const row = { id: `c${rows.size + 1}`, isActive: true, lastUsedAt: null, lastError: null, createdAt: new Date(), updatedAt: new Date(), ...data }; rows.set(row.id as string, row); return pick(row, select); },
    update: async ({ where, data, select }: { where: { id: string }; data: Row; select?: Record<string, boolean> }) => { const row = { ...rows.get(where.id)!, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) }; rows.set(where.id, row); return pick(row, select); },
    delete: async ({ where }: { where: { id: string } }) => { const r = rows.get(where.id); rows.delete(where.id); return r; },
  },
  domain: { count: async () => 0, findMany: async () => [] },
};
const pick = (row: Row, select?: Record<string, boolean>) => (select ? Object.fromEntries(Object.entries(row).filter(([k]) => select[k])) : row);
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { OVH: 'OVH' } }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => ({ acmeCredentialId: null }) }));
const ovhTest = jest.fn(async () => ({ success: true, account: { nichandle: 'xx' } }));
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { testConnection: ovhTest, listDomains: async () => ['ovh-zone.example'] } }));

const { CreateDnsCredentialBodySchema, UpdateDnsCredentialSchema, foreignFields } = await import('../src/schemas/ovh.js');
const { decrypt } = await import('../src/utils/encryption.js');
const cloudflare = (await import('../src/services/cloudflareService.js')).default;
const router = (await import('../src/routes/ovh/credentials.js')).default;
const app = express(); app.use(express.json()); app.use('/ovh', router);

describe('Zod per provider', () => {
  it('OVH needs name + 3 keys (+ optional endpoint); a body without provider is OVH; Cloudflare needs apiToken only', () => {
    expect(CreateDnsCredentialBodySchema.safeParse({ name: 'legacy', appKey: 'a', appSecret: 'b', consumerKey: 'c' })).toMatchObject({ success: true, data: { provider: 'OVH' } });
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'OVH', name: 'x', appKey: 'a', appSecret: 'b' }).success).toBe(false);
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'CLOUDFLARE', name: 'cf', apiToken: 'tok' }).success).toBe(true);
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'CLOUDFLARE', name: 'cf', apiToken: 'tok', zoneApiToken: 'z' }).success).toBe(true);
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'CLOUDFLARE', name: 'cf' }).success).toBe(false);
    // fields of another provider are rejected (.strict)
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'CLOUDFLARE', name: 'cf', apiToken: 't', appKey: 'a' }).success).toBe(false);
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'OVH', name: 'x', appKey: 'a', appSecret: 'b', consumerKey: 'c', apiToken: 't' }).success).toBe(false);
    expect(CreateDnsCredentialBodySchema.safeParse({ provider: 'ROUTE53', name: 'r' }).success).toBe(false);
  });
  it('update: any subset, strict; foreignFields names the other provider\'s fields', () => {
    expect(UpdateDnsCredentialSchema.safeParse({ name: 'n', apiToken: 't' }).success).toBe(true);
    expect(UpdateDnsCredentialSchema.safeParse({ bogus: 1 }).success).toBe(false);
    expect(foreignFields('OVH', { apiToken: 't', name: 'n' })).toEqual(['apiToken']);
    expect(foreignFields('CLOUDFLARE', { appKey: 'a', endpoint: 'ovh-eu' })).toEqual(['appKey', 'endpoint']);
    expect(foreignFields('CLOUDFLARE', { zoneApiToken: 'z', isActive: false })).toEqual([]);
  });
});

describe('routes', () => {
  it('creates a Cloudflare credential encrypted at rest, never returns a secret, lists it with its provider', async () => {
    const r = await request(app).post('/ovh/credentials').send({ provider: 'CLOUDFLARE', name: 'cf-main', apiToken: 'cf-secret-token' }).expect(201);
    expect(r.body).toMatchObject({ name: 'cf-main', provider: 'CLOUDFLARE', endpoint: null });
    expect(JSON.stringify(r.body)).not.toMatch(/cf-secret-token|apiToken|appKey/);
    const stored = rows.get(r.body.id)!;
    expect(stored.apiToken).not.toBe('cf-secret-token');
    expect(decrypt(stored.apiToken as string)).toBe('cf-secret-token');
    expect(stored.zoneApiToken).toBeNull();
    const list = await request(app).get('/ovh/credentials').expect(200);
    expect(list.body[0]).toMatchObject({ provider: 'CLOUDFLARE', _count: { domains: 0 } });
    expect(JSON.stringify(list.body)).not.toMatch(/apiToken|appSecret/);
  });
  it('creates a legacy OVH body unchanged (provider defaulted), keys encrypted', async () => {
    const r = await request(app).post('/ovh/credentials').send({ name: 'ovh-main', appKey: 'AK', appSecret: 'AS', consumerKey: 'CK', endpoint: 'ovh-ca' }).expect(201);
    expect(r.body).toMatchObject({ provider: 'OVH', endpoint: 'ovh-ca' });
    expect(decrypt(rows.get(r.body.id)!.consumerKey as string)).toBe('CK');
  });
  it('update refuses another provider\'s fields (400) and re-encrypts its own; 404 unknown', async () => {
    const cf = [...rows.values()].find(r => r.provider === 'CLOUDFLARE')!;
    await request(app).put(`/ovh/credentials/${cf.id}`).send({ appKey: 'nope' }).expect(400);
    await request(app).put(`/ovh/credentials/${cf.id}`).send({ apiToken: 'rotated', isActive: false }).expect(200);
    expect(decrypt(rows.get(cf.id as string)!.apiToken as string)).toBe('rotated');
    expect(rows.get(cf.id as string)!.isActive).toBe(false);
    await request(app).put('/ovh/credentials/ghost').send({ name: 'x' }).expect(404);
  });
  it('test and zones dispatch per provider (Cloudflare via the API, OVH via ovhService)', async () => {
    const cf = [...rows.values()].find(r => r.provider === 'CLOUDFLARE')!;
    const ovh = [...rows.values()].find(r => r.provider === 'OVH')!;
    const fetchMock = jest.fn(async (url: string | URL | Request) => {
      const u = String(url);
      const body = u.endsWith('/user/tokens/verify') ? { success: true, result: { status: 'active' } } : { success: true, result: [{ name: 'cf-zone.example' }], result_info: { page: 1, total_pages: 1 } };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const realFetch = globalThis.fetch; globalThis.fetch = fetchMock as unknown as typeof fetch;
    try {
      const t = await request(app).post(`/ovh/credentials/${cf.id}/test`).expect(200);
      expect(t.body).toMatchObject({ success: true, status: 'active' });
      const auth = (fetchMock.mock.calls[0] as unknown[])[1] as { headers: { Authorization: string } };
      expect(auth.headers.Authorization).toBe('Bearer rotated');
      const z = await request(app).get(`/ovh/credentials/${cf.id}/domains`).expect(200);
      expect(z.body).toEqual(['cf-zone.example']);
      const o = await request(app).post(`/ovh/credentials/${ovh.id}/test`).expect(200);
      expect(o.body.success).toBe(true); expect(ovhTest).toHaveBeenCalled();
    } finally { globalThis.fetch = realFetch; }
  });
});

describe('cloudflareService', () => {
  it('rejected / inactive tokens → success:false with Cloudflare\'s message, never the token itself; non-CF credential → clear error', async () => {
    const enc = (await import('../src/utils/encryption.js')).encrypt;
    const cred = { apiToken: enc('top-secret'), zoneApiToken: null };
    const rejected = async () => new Response(JSON.stringify({ success: false, errors: [{ code: 1000, message: 'Invalid API Token' }] }), { status: 401 });
    const r1 = await cloudflare.verifyToken(cred, rejected as unknown as typeof fetch);
    expect(r1).toMatchObject({ success: false, error: 'Invalid API Token' });
    expect(JSON.stringify(r1)).not.toMatch(/top-secret/);
    const inactive = async () => new Response(JSON.stringify({ success: true, result: { status: 'disabled' } }), { status: 200 });
    expect(await cloudflare.verifyToken(cred, inactive as unknown as typeof fetch)).toMatchObject({ success: false, status: 'disabled' });
    expect(await cloudflare.verifyToken({ apiToken: null })).toMatchObject({ success: false, error: 'Cloudflare credential has no API token' });
    await expect(cloudflare.listZones(cred, rejected as unknown as typeof fetch)).rejects.toThrow('Invalid API Token');
  });
});

describe('snapshot restorer', () => {
  it('restores a Cloudflare credential with its provider and tokens; an old snapshot row (no provider) is OVH', async () => {
    const { restoreOvhCredential } = await import('../src/services/snapshot/recordRestorersFull.js');
    const created: Row[] = [];
    const db = { dnsCredential: { findUnique: async () => null, create: async ({ data }: { data: Row }) => { created.push(data); return { id: 'new', ...data }; } } };
    const ctx = { db, options: {}, counter: { created: 0, skipped: 0, errors: 0 }, ids: { ovhCredentials: new Map() } } as never;
    await restoreOvhCredential({ name: 'cf', provider: 'CLOUDFLARE', apiToken: 'enc-token', zoneApiToken: null, isActive: true }, ctx);
    await restoreOvhCredential({ name: 'old', appKey: 'a', appSecret: 'b', consumerKey: 'c', endpoint: 'ovh-eu' }, ctx);
    expect(created[0]).toMatchObject({ provider: 'CLOUDFLARE', apiToken: 'enc-token', endpoint: null, appKey: null });
    expect(created[1]).toMatchObject({ provider: 'OVH', appKey: 'a', endpoint: 'ovh-eu', apiToken: null });
  });
});
