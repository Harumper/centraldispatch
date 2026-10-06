/**
 * U2 — dependency-aware deletion, one 409 shape ({ code: 'HAS_DEPENDENCIES', dependencies }):
 *  - instance with domains or children → refused (used to detach the domains silently);
 *  - OVH credential that is the ACME hub (AppSettings.acmeCredentialId) or REALLY used by a domain's
 *    DynHost in OVH_API mode → refused; a phantom Domain.dnsCredentialId (native/absent DynHost) does not count;
 *  - middleware preset still referenced by routes → refused; clean cases still delete.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const db = {
  instance: { id: 'i1', name: 'beta', containerName: 'traefik-beta', wafContainerName: null, domains: [] as Array<{ id: string; name: string }>, children: [] as Array<{ id: string; name: string }>, parent: null },
  domainsOfCredential: [] as Array<{ id: string; name: string }>,
  domainsIssuing: [] as Array<{ id: string; name: string }>,
  routesUsingPreset: [] as Array<{ id: string; name: string }>,
};
const instanceDelete = jest.fn(async () => ({}));
const credentialDelete = jest.fn(async () => ({ name: 'hub' }));
const presetDelete = jest.fn(async () => ({}));
// L3: the guard asks twice — DynHost (OVH_API) usage, then domains issuing directly with the credential.
const domainFindMany = jest.fn(async (a: { where: Record<string, unknown> }) => ('acmeCredentialId' in a.where ? db.domainsIssuing : db.domainsOfCredential));
let settings: Record<string, unknown> = {};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  $transaction: async (ops: unknown[]) => Promise.all(ops),
  traefikInstance: { findUnique: async () => db.instance, delete: instanceDelete },
  domain: { updateMany: async () => ({}), findMany: domainFindMany },
  traefikConfig: { deleteMany: async () => ({}) },
  dnsCredential: { findUnique: async () => ({ id: 'k1', name: 'hub' }), delete: credentialDelete },
  middlewarePreset: { findUnique: async ({ where }: { where: { name: string } }) => ({ name: where.name, isSystem: false }), delete: presetDelete },
  route: { findMany: async () => db.routesUsingPreset },
} }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => settings, refreshSettings: async () => settings, onSettingsChange: () => () => {}, resolveTraefikImage: async () => 'traefik:v3' }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { DELETE: 'DELETE' }, AuditCategory: { SYSTEM: 'SYSTEM', OVH: 'OVH', TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { removeInstanceContainer: async () => ({ removed: true }), teardownInstanceNetwork: async () => {}, autoApplyConfig: async () => {}, autoApplyAllDirty: async () => {}, markConfigDirty: async () => {} } }));
jest.unstable_mockModule('../src/services/wafService.js', () => ({ default: { undeploy: async () => ({}) } }));
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { testConnection: async () => ({ success: true }) } }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ encrypt: (v: string) => v, decrypt: (v: string) => v }));

const instances = (await import('../src/routes/traefik/instances.js')).default;
const credentials = (await import('../src/routes/ovh/credentials.js')).default;
const middlewares = (await import('../src/routes/middlewares.js')).default;
const app = express(); app.use(express.json());
app.use('/traefik', instances); app.use('/ovh', credentials); app.use('/middlewares', middlewares);

beforeEach(() => {
  db.instance.domains = []; db.instance.children = []; db.domainsOfCredential = []; db.domainsIssuing = []; db.routesUsingPreset = []; settings = {};
  [instanceDelete, credentialDelete, presetDelete, domainFindMany].forEach(m => m.mockClear());
});

describe('instance deletion', () => {
  it('with assigned domains → 409 HAS_DEPENDENCIES listing them, nothing deleted', async () => {
    db.instance.domains = [{ id: 'd1', name: 'a.fr' }, { id: 'd2', name: 'b.fr' }];
    const r = await request(app).delete('/traefik/instances/i1').expect(409);
    expect(r.body.code).toBe('HAS_DEPENDENCIES');
    expect(r.body.dependencies).toEqual([expect.objectContaining({ kind: 'domains', count: 2, items: [{ id: 'd1', name: 'a.fr' }, { id: 'd2', name: 'b.fr' }] })]);
    expect(instanceDelete).not.toHaveBeenCalled();
  });
  it('with child instances → 409 (children listed); clean → deleted', async () => {
    db.instance.children = [{ id: 'c1', name: 'child' }];
    const r = await request(app).delete('/traefik/instances/i1').expect(409);
    expect(r.body.dependencies[0]).toMatchObject({ kind: 'child instances', count: 1 });
    db.instance.children = [];
    await request(app).delete('/traefik/instances/i1').expect(200);
    expect(instanceDelete).toHaveBeenCalledTimes(1);
  });
});

describe('OVH credential deletion', () => {
  it('ACME hub credential → 409 with the hub dependency and a hint; nothing deleted', async () => {
    settings = { acmeCredentialId: 'k1' };
    const r = await request(app).delete('/ovh/credentials/k1').expect(409);
    expect(r.body.code).toBe('HAS_DEPENDENCIES');
    expect(r.body.dependencies[0]).toMatchObject({ kind: 'ACME hub', count: 1 });
    expect(r.body.dependencies[0].hint).toMatch(/Settings → ACME/);
    expect(credentialDelete).not.toHaveBeenCalled();
  });
  it('domain using it via DynHost OVH_API → 409 naming the real usage; another credential as hub + no real usage → deleted', async () => {
    db.domainsOfCredential = [{ id: 'd1', name: 'gamma.example.test' }];
    const r = await request(app).delete('/ovh/credentials/k1').expect(409);
    expect(r.body.dependencies[0]).toMatchObject({ kind: 'domains using it for DynHost (OVH_API)', count: 1, items: [{ id: 'd1', name: 'gamma.example.test' }] });
    expect(r.body.dependencies[0].hint).toMatch(/DynHost tab/);
    db.domainsOfCredential = []; settings = { acmeCredentialId: 'other' };
    await request(app).delete('/ovh/credentials/k1').expect(200);
    expect(credentialDelete).toHaveBeenCalledTimes(1);
  });
  it('only REAL usage is queried: DynHost in OVH_API mode (phantom links never block) and direct issuance (L3)', async () => {
    settings = { acmeCredentialId: 'other' };
    await request(app).delete('/ovh/credentials/k1').expect(200);
    expect(domainFindMany).toHaveBeenCalledTimes(2);
    expect(domainFindMany.mock.calls[0][0].where).toEqual({ dnsCredentialId: 'k1', dynHost: { is: { provider: 'OVH_API' } } });
    expect(domainFindMany.mock.calls[1][0].where).toEqual({ acmeCredentialId: 'k1' });
  });
  it('L3: a domain issuing its certificates directly with the credential → 409 naming that usage', async () => {
    settings = { acmeCredentialId: 'other' }; db.domainsIssuing = [{ id: 'd9', name: 'cf.example' }];
    const r = await request(app).delete('/ovh/credentials/k1').expect(409);
    expect(r.body.dependencies[0]).toMatchObject({ kind: 'domains issuing their certificates with it', count: 1, items: [{ id: 'd9', name: 'cf.example' }] });
    expect(r.body.dependencies[0].hint).toMatch(/Certificate tab/);
    expect(credentialDelete).not.toHaveBeenCalled();
  });
});

describe('middleware preset deletion', () => {
  it('referenced by routes → 409 listing the routes; unreferenced → deleted', async () => {
    db.routesUsingPreset = [{ id: 'r1', name: 'app' }];
    const r = await request(app).delete('/middlewares/presets/rate-limit').expect(409);
    expect(r.body.dependencies[0]).toMatchObject({ kind: 'routes', count: 1, items: [{ id: 'r1', name: 'app' }] });
    expect(presetDelete).not.toHaveBeenCalled();
    db.routesUsingPreset = [];
    await request(app).delete('/middlewares/presets/rate-limit').expect(200);
    expect(presetDelete).toHaveBeenCalledTimes(1);
  });
});
