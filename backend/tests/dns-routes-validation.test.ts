// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot D2 — local DNS routes:
 *  5b every mutation route is Zod-validated (invalid → 400 naming the field; valid → passes with parsed values);
 *  5a PUT /settings/forwarders writes AppSettings.dnsForwarders and lets forwardersSync push
 *     (it used to push straight to Technitium, silently reverted by the next sync).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const dns = {
  createZone: jest.fn(async (z: string) => ({ ok: true, zone: z })),
  addRecord: jest.fn(async (_z: string, r: Record<string, unknown>) => ({ ok: true, record: r })),
  deleteRecord: jest.fn(async () => true),
  setupLocalDomain: jest.fn(async () => ({ success: true })),
  setForwarders: jest.fn(async () => ({ ok: true })),
  listZones: async () => [],
  isLocalDomain: () => false,
};
jest.unstable_mockModule('../src/services/dnsService.js', () => ({ default: dns }));
const upsert = jest.fn(async (args: { update: Record<string, unknown> }) => ({ id: 'default', ...args.update }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { appSettings: { upsert }, domain: { findUnique: async () => null } } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => {} } }));
const listeners: Array<(s: Record<string, unknown>) => void> = [];
let settings: Record<string, unknown> = { dnsForwarders: ['1.1.1.1'] };
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({
  refreshSettings: async () => { settings = { ...settings, dnsForwarders: (upsert.mock.calls.at(-1)?.[0].update.dnsForwarders as string[]) ?? settings.dnsForwarders }; listeners.forEach(l => l(settings)); return settings; },
  getSettings: async () => settings,
  onSettingsChange: (l: (s: Record<string, unknown>) => void) => { listeners.push(l); return () => {}; },
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', DELETE: 'DELETE', UPDATE: 'UPDATE' } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const routes = (await import('../src/routes/dns.js')).default;
const { initForwardersSync } = await import('../src/services/dns/forwardersSync.js');
const app = express();
app.use(express.json());
app.use('/dns', routes);

beforeEach(() => { for (const f of Object.values(dns)) if (typeof f === 'function' && 'mockClear' in f) (f as jest.Mock).mockClear(); upsert.mockClear(); });

describe('5b. validation', () => {
  it('POST /zones: malformed zone → 400 naming the field; valid → created', async () => {
    const bad = await request(app).post('/dns/zones').send({ zone: 'bad_zone!' }).expect(400);
    expect(bad.body.error).toMatch(/zone/);
    await request(app).post('/dns/zones').send({ zone: 'lab.example.test' }).expect(200);
    expect(dns.createZone).toHaveBeenCalledWith('lab.example.test');
  });

  it.each([
    ['unknown type', { type: 'SPF', value: 'x' }, /type/],
    ['negative ttl', { type: 'A', value: '10.0.0.1', ttl: -5 }, /ttl/],
    ['A with a hostname value', { type: 'A', value: 'host.example.test' }, /IPv4/],
    ['AAAA with an IPv4 value', { type: 'AAAA', value: '10.0.0.1' }, /IPv6/],
    ['CNAME with garbage', { type: 'CNAME', value: 'not a host name' }, /hostname/],
    ['malformed subdomain', { subdomain: 'bad label!', type: 'A', value: '10.0.0.1' }, /subdomain/],
    ['unknown key', { type: 'A', value: '10.0.0.1', evil: true }, /evil|Unrecognized/],
  ])('POST /zones/:zone/records rejects %s', async (_l, body, re) => {
    const res = await request(app).post('/dns/zones/lab.example.test/records').send(body).expect(400);
    expect(res.body.error).toMatch(re);
    expect(dns.addRecord).not.toHaveBeenCalled();
  });

  it('POST /zones/:zone/records accepts A, AAAA, CNAME (trailing dot), MX with priority, TXT', async () => {
    for (const body of [
      { subdomain: 'pve', type: 'A', value: '10.0.0.50', ttl: 300 },
      { subdomain: 'v6', type: 'AAAA', value: '2001:db8::1' },
      { subdomain: 'www', type: 'CNAME', value: 'lab.example.test.' },
      { type: 'MX', value: 'mail.example.test', priority: 10 },
      { subdomain: '_dmarc', type: 'TXT', value: 'v=DMARC1; p=none' },
    ]) await request(app).post('/dns/zones/lab.example.test/records').send(body).expect(200);
    expect(dns.addRecord).toHaveBeenCalledTimes(5);
    expect(dns.addRecord.mock.calls[0][1]).toEqual({ subdomain: 'pve', type: 'A', value: '10.0.0.50', ttl: 300 });
  });

  it('DELETE /zones/:zone/records and POST /local/setup are validated too', async () => {
    await request(app).delete('/dns/zones/lab.example.test/records').send({ value: '' }).expect(400);
    await request(app).delete('/dns/zones/lab.example.test/records').send({ subdomain: 'pve', type: 'A', value: '10.0.0.50' }).expect(200);
    await request(app).post('/dns/local/setup').send({ domain: 'home.lan', serverIp: 'not-an-ip' }).expect(400);
    await request(app).post('/dns/local/setup').send({ domain: 'home.lan', serverIp: '10.0.0.53' }).expect(200);
  });
});

describe('5a. forwarders: AppSettings is the single source of truth', () => {
  it('PUT writes AppSettings.dnsForwarders, the sync pushes to Technitium, the route never pushes directly', async () => {
    await initForwardersSync(); // subscribes like the app does at boot
    dns.setForwarders.mockClear();
    const res = await request(app).put('/dns/settings/forwarders').send({ forwarders: ['9.9.9.9', '149.112.112.112'] }).expect(200);
    expect(res.body).toEqual({ success: true, forwarders: ['9.9.9.9', '149.112.112.112'] });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { dnsForwarders: ['9.9.9.9', '149.112.112.112'] } }));
    expect(dns.setForwarders).toHaveBeenCalledTimes(1);           // by the sync listener
    expect(dns.setForwarders).toHaveBeenCalledWith(['9.9.9.9', '149.112.112.112']);

    // A later boot sync re-reads AppSettings and pushes the SAME value: nothing reverted.
    dns.setForwarders.mockClear();
    expect(settings.dnsForwarders).toEqual(['9.9.9.9', '149.112.112.112']);
  });
  it('rejects an empty list and a malformed body', async () => {
    await request(app).put('/dns/settings/forwarders').send({ forwarders: [] }).expect(400);
    await request(app).put('/dns/settings/forwarders').send({ forwarders: 'x' }).expect(400);
    expect(upsert).not.toHaveBeenCalled();
  });
});
