/**
 * Split-DNS S2 — (1) `localZone` on GET /domains and GET /domains/:id from the Technitium
 * zone list, false everywhere when Technitium is down; (2) setupLocalDomain points the
 * wildcard at settings.localDnsTargetIp, falling back to DNS_SERVER_IP.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const listZones = jest.fn<() => Promise<Record<string, unknown>[]>>();
const setup = jest.fn(async (_c: unknown, domain: string, ip: string) => ({ zone: domain, subdomain: '@', serverIp: ip, success: true }));
let settings: Record<string, unknown> = {};
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => settings, refreshSettings: async () => settings, onSettingsChange: () => () => {}, resolveTraefikImage: async () => 'traefik:v3' }));
jest.unstable_mockModule('../src/services/dns/localDomainManager.js', () => ({ setupLocalDomain: setup, removeLocalDomain: async () => ({ success: true }) }));
jest.unstable_mockModule('../src/services/dns/recordManager.js', () => ({
  listZones: () => listZones(), createZone: async () => ({}), deleteZone: async () => true, getRecords: async () => [], getAllRecords: async () => [], addRecord: async () => ({}), deleteRecord: async () => true,
}));
const DOMAINS = [{ id: 'd1', name: 'lab.example.test', provider: 'OVH' }, { id: 'd2', name: 'city-demo.com', provider: 'OVH' }, { id: 'd3', name: 'nas.lan', provider: 'LOCAL' }];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: { findMany: async () => DOMAINS, findUnique: async ({ where }: { where: { id: string } }) => DOMAINS.find(d => d.id === where.id) ?? null },
} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {}, AuditCategory: {} }));
jest.unstable_mockModule('../src/services/certificateService.js', () => ({ default: { generateCertificate: async () => ({}) } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => {} } }));

const dnsService = (await import('../src/services/dnsService.js')).default;
const routes = (await import('../src/routes/domains/domains.js')).default;
const app = express(); app.use(express.json()); app.use('/domains', routes);

beforeEach(() => { listZones.mockReset(); setup.mockClear(); settings = {}; });

describe('localZone flag', () => {
  it('true only for domains whose exact zone exists in Technitium (case-insensitive), on the list and the detail', async () => {
    listZones.mockResolvedValue([{ name: 'LAB.example.test' }, { name: 'nas.lan' }, { name: 'other.zone' }]);
    const list = await request(app).get('/domains').expect(200);
    expect(Object.fromEntries(list.body.map((d: { name: string; localZone: boolean }) => [d.name, d.localZone]))).toEqual({ 'lab.example.test': true, 'city-demo.com': false, 'nas.lan': true });
    const detail = await request(app).get('/domains/d2').expect(200);
    expect(detail.body.localZone).toBe(false);
    expect((await request(app).get('/domains/d1').expect(200)).body.localZone).toBe(true);
  });

  it('Technitium unreachable → 200, every localZone false (never breaks the domain pages)', async () => {
    listZones.mockRejectedValue(new Error('ECONNREFUSED'));
    const list = await request(app).get('/domains').expect(200);
    expect(list.body.every((d: { localZone: boolean }) => d.localZone === false)).toBe(true);
  });
});

describe('setupLocalDomain target IP', () => {
  it('uses settings.localDnsTargetIp when set', async () => {
    settings = { localDnsTargetIp: '10.0.60.10' };
    await dnsService.setupLocalDomain('lab.example.test');
    expect(setup).toHaveBeenCalledWith(expect.anything(), 'lab.example.test', '10.0.60.10');
  });

  it('falls back to DNS_SERVER_IP when the setting is empty; an explicit IP always wins', async () => {
    settings = { localDnsTargetIp: null };
    await dnsService.setupLocalDomain('lab.example.test');
    expect(setup.mock.calls[0][2]).toBe(process.env.DNS_SERVER_IP || '127.0.0.1');
    await dnsService.setupLocalDomain('lab.example.test', '192.168.1.5');
    expect(setup.mock.calls[1][2]).toBe('192.168.1.5');
  });
});
