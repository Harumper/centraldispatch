// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot A1 — per-domain cert mode guards on the domain routes:
 *  - create: a local-suffix name asking HTTP_PER_HOST is stored DNS_WILDCARD (+ warning);
 *    a public name may take either mode; no mode → default DNS_WILDCARD;
 *  - update: a domain with a Technitium zone (localZone) asking HTTP_PER_HOST is kept
 *    DNS_WILDCARD (+ warning); a public domain switches freely; no certMode → untouched;
 *  - pure helpers (resolveCertMode / isInternalDomain / pinWildcardForLocalZone).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const created = jest.fn(async (a: { data: Record<string, unknown> }) => ({ id: 'd-new', ...a.data, traefik: null }));
const updated = jest.fn(async (a: { where: { id: string }; data: Record<string, unknown> }) => ({ id: a.where.id, name: 'x', ...a.data, traefik: null }));
const updateMany = jest.fn(async () => ({ count: 1 }));
let existing: Record<string, unknown> = { id: 'd1', name: 'lab.example.test', certMode: 'DNS_WILDCARD', traefikId: null };
const db = { domain: { create: created, update: updated, updateMany, findUnique: async () => existing } };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: { isLocalDomain: (n: string) => /\.(lan|local)$/.test(n), setupLocalDomain: async () => ({ success: true }) } }));
let zones = new Set<string>();
jest.unstable_mockModule('../src/services/dns/localZoneMarker.js', () => ({ localZoneNames: async () => zones, withLocalZone: (d: unknown) => d }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}) } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { DOMAIN: 'DOMAIN' } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const domains = (await import('../src/routes/domains/domains.js')).default;
const { resolveCertMode, isInternalDomain, pinWildcardForLocalZone } = await import('../src/services/acme/certMode.js');
const app = express(); app.use(express.json()); app.use('/domains', domains);
const body = (name: string, over: Record<string, unknown> = {}) => ({ name, description: '', traefikId: null, certificateType: 'LETSENCRYPT', wildcardSans: [], wwwRedirect: 'NONE', forceHttps: true, ...over });

beforeEach(() => { created.mockClear(); updated.mockClear(); updateMany.mockClear(); zones = new Set(); existing = { id: 'd1', name: 'lab.example.test', certMode: 'DNS_WILDCARD', traefikId: null }; });

describe('POST /domains', () => {
  it('local suffix + HTTP_PER_HOST → stored DNS_WILDCARD with a warning', async () => {
    const r = await request(app).post('/domains').send(body('nas.lan', { certMode: 'HTTP_PER_HOST' })).expect(201);
    expect(created.mock.calls[0][0].data.certMode).toBe('DNS_WILDCARD');
    expect(r.body.certModeWarning).toMatch(/HTTP_PER_HOST is only possible for a public domain/);
  });
  it('public name → HTTP_PER_HOST accepted; no certMode → DNS_WILDCARD default, no warning', async () => {
    let r = await request(app).post('/domains').send(body('shop.example.test', { certMode: 'HTTP_PER_HOST' })).expect(201);
    expect(created.mock.calls[0][0].data.certMode).toBe('HTTP_PER_HOST');
    expect(r.body.certModeWarning).toBeNull();
    r = await request(app).post('/domains').send(body('plain.example.test')).expect(201);
    expect(created.mock.calls[1][0].data.certMode).toBe('DNS_WILDCARD');
    expect(r.body.certModeWarning).toBeNull();
  });
  it('rejects an unknown mode (Zod, strict)', async () => {
    const r = await request(app).post('/domains').send(body('x.example.test', { certMode: 'MANUAL' })).expect(400);
    expect(r.body.error).toMatch(/certMode/);
  });
});

describe('PUT /domains/:id', () => {
  it('domain with a Technitium zone asking HTTP_PER_HOST → kept DNS_WILDCARD + warning', async () => {
    zones = new Set(['lab.example.test']);
    const r = await request(app).put('/domains/d1').send({ certMode: 'HTTP_PER_HOST' }).expect(200);
    expect(updated.mock.calls[0][0].data.certMode).toBe('DNS_WILDCARD');
    expect(r.body.certModeWarning).toMatch(/Technitium zone/);
  });
  it('public domain switches to HTTP_PER_HOST and back; an update without certMode leaves it untouched', async () => {
    existing = { ...existing, name: 'shop.example.test' };
    await request(app).put('/domains/d1').send({ certMode: 'HTTP_PER_HOST' }).expect(200);
    expect(updated.mock.calls[0][0].data.certMode).toBe('HTTP_PER_HOST');
    await request(app).put('/domains/d1').send({ certMode: 'DNS_WILDCARD' }).expect(200);
    expect(updated.mock.calls[1][0].data.certMode).toBe('DNS_WILDCARD');
    await request(app).put('/domains/d1').send({ description: 'no mode here' }).expect(200);
    expect(updated.mock.calls[2][0].data.certMode).toBeUndefined();
  });
});

describe('certMode helpers', () => {
  it('isInternalDomain: local suffix or Technitium zone; resolveCertMode keeps the current mode when nothing is requested', async () => {
    expect(await isInternalDomain('nas.lan')).toBe(true);
    expect(await isInternalDomain('pub.example.test', { zones: new Set(['pub.example.test']) })).toBe(true);
    expect(await isInternalDomain('pub.example.test', { zones: new Set() })).toBe(false);
    expect(await resolveCertMode('pub.example.test', undefined, 'HTTP_PER_HOST')).toEqual({ certMode: 'HTTP_PER_HOST', forced: false, reason: null });
    expect((await resolveCertMode('nas.lan', 'HTTP_PER_HOST')).forced).toBe(true);
  });
  it('pinWildcardForLocalZone only rewrites HTTP_PER_HOST rows of that name', async () => {
    await pinWildcardForLocalZone('Lab.Example.Test');
    expect(updateMany).toHaveBeenCalledWith({ where: { name: 'lab.example.test', certMode: 'HTTP_PER_HOST' }, data: { certMode: 'DNS_WILDCARD' } });
  });
});
