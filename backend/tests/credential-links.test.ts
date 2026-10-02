/**
 * Phantom credential links — Domain.dnsCredentialId is only read by a DynHost in OVH_API
 * mode. The DynHost handlers must not leave a link behind:
 *  - switching an existing DynHost away from OVH_API clears the domain's link;
 *  - deleting the DynHost clears it;
 *  - an OVH_API DynHost keeps it.
 * Plus the pure filters of utils/credentialUsage.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const domainUpdateMany = jest.fn(async (_a: { where: Record<string, unknown>; data: Record<string, unknown> }) => ({ count: 1 }));
let existing: Record<string, unknown> | null = null;
const db = {
  domain: { findUnique: async () => ({ id: 'd1', name: 'gamma.example.test', dnsCredentialId: 'k1' }), updateMany: domainUpdateMany },
  dynHostConfig: {
    findUnique: async () => existing,
    update: async (a: { data: Record<string, unknown> }) => ({ id: 'dh1', hostname: 'gamma.example.test', ...a.data, domain: { id: 'd1', name: 'gamma.example.test', dnsCredentialId: 'k1' } }),
    create: async (a: { data: Record<string, unknown> }) => ({ id: 'dh1', ...a.data, domain: { id: 'd1', name: 'gamma.example.test', dnsCredentialId: 'k1' } }),
    delete: async () => ({}),
  },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/services/dynhostService.js', () => ({ getPublicIp: async () => '1.2.3.4', checkAndUpdateConfig: async () => ({}), encryptCredentials: (u: string, p: string) => ({ username: `enc:${u}`, password: `enc:${p}` }) }));
jest.unstable_mockModule('../src/services/schedulerService.js', () => ({ getSchedulerStatus: () => ({}) }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { DOMAIN: 'DOMAIN' } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const dynhost = (await import('../src/routes/dynhost.js')).default;
const { realCredentialUsageWhere, dynHostCredentialUsageWhere, PHANTOM_CREDENTIAL_LINK_WHERE } = await import('../src/utils/credentialUsage.js');
const app = express(); app.use(express.json()); app.use('/dynhost', dynhost);
const CLEAR = { where: { id: 'd1', dnsCredentialId: { not: null } }, data: { dnsCredentialId: null } };

beforeEach(() => { domainUpdateMany.mockClear(); existing = { id: 'dh1', domainId: 'd1', provider: 'OVH_API', hostname: 'gamma.example.test', username: 'OVH_API', password: 'OVH_API' }; });

describe('DynHost handlers never leave a phantom credential link', () => {
  it('switching from OVH_API to the native OVH DynHost clears Domain.dnsCredentialId', async () => {
    await request(app).post('/dynhost/domain/d1').send({ provider: 'OVH', hostname: 'gamma.example.test', username: 'u', password: 'p' }).expect(200);
    expect(domainUpdateMany).toHaveBeenCalledWith(CLEAR);
  });
  it('saving an OVH_API DynHost keeps the link', async () => {
    await request(app).post('/dynhost/domain/d1').send({ provider: 'OVH_API', hostname: 'gamma.example.test' }).expect(200);
    expect(domainUpdateMany).not.toHaveBeenCalled();
  });
  it('creating a native DynHost on a domain carrying a stale link clears it', async () => {
    existing = null;
    await request(app).post('/dynhost/domain/d1').send({ provider: 'OVH', hostname: 'gamma.example.test', username: 'u', password: 'p' }).expect(200);
    expect(domainUpdateMany).toHaveBeenCalledWith(CLEAR);
  });
  it('deleting the DynHost clears the link', async () => {
    await request(app).delete('/dynhost/domain/d1').expect(200);
    expect(domainUpdateMany).toHaveBeenCalledWith(CLEAR);
  });
});

describe('credentialUsage filters', () => {
  it('real usage = link + DynHost OVH_API; phantom = link + (no DynHost | non-OVH_API DynHost)', () => {
    // L3: real usage = DynHost OVH_API link OR direct issuance; the DynHost-only predicate is kept apart.
    expect(realCredentialUsageWhere('k1')).toEqual({ OR: [{ dnsCredentialId: 'k1', dynHost: { is: { provider: 'OVH_API' } } }, { acmeCredentialId: 'k1' }] });
    expect(dynHostCredentialUsageWhere('k1')).toEqual({ dnsCredentialId: 'k1', dynHost: { is: { provider: 'OVH_API' } } });
    expect(PHANTOM_CREDENTIAL_LINK_WHERE).toEqual({ dnsCredentialId: { not: null }, OR: [{ dynHost: { is: null } }, { dynHost: { is: { provider: { not: 'OVH_API' } } } }] });
  });
});
