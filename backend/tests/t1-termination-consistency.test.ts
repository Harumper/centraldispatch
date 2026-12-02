// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lot 2 — never "database ≠ reality" in silence. Each combination the generator used to
 * neutralize quietly is now refused (or explicitly normalized) at the door:
 *  - enabling a WAF on a Dispatcher that terminates domains itself (settings route AND instance update);
 *  - reassigning a Dispatcher-terminated domain where it cannot terminate (validateTermination);
 *  - a CENTRAL custody with the termination on the Master (refused; never stored as a phantom);
 *  - lot 2-bis: a role / parent change of a Dispatcher terminating domains (re-validated in the target state).
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, any>;
const pass = () => (_r: unknown, _s: unknown, next: () => void) => next();
const state = { domain: {} as Row, instance: {} as Row, terminating: [] as Row[], wished: [] as Row[] };
const domainUpdate = jest.fn(async (a: { where: { id: string }; data: Row }) => ({ ...state.domain, ...a.data, traefik: null }));
const instanceUpdate = jest.fn(async (a: { data: Row }) => ({ ...state.instance, ...a.data }));
const db = {
  domain: {
    findUnique: async () => state.domain,
    findMany: async (a: { where?: { OR?: unknown; tlsTermination?: string } }) => (a?.where?.OR ? state.terminating : a?.where?.tlsTermination === 'DISPATCHER' ? state.wished : []),
    update: domainUpdate, count: async () => 0,
  },
  traefikInstance: { findUnique: async () => state.instance, update: instanceUpdate, findMany: async () => [] },
  entryPoint: { update: async () => ({}) },
  appSettings: { findUnique: async () => ({ masterTlsSource: 'TRAEFIK_ACME', acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' }) },
  issuedCertificate: { count: async () => 0 },
  $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { DOMAIN: 'DOMAIN', TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({ applied: true }), markConfigDirty: async () => {} } }));
jest.unstable_mockModule('../src/services/wafService.js', () => ({ default: { deploy: async () => ({}) } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: pass, accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/services/dns/localZoneMarker.js', () => ({ localZoneNames: async () => new Set(), withLocalZone: (d: unknown) => d }));

const { custodyDecision, wafEnableRefusal } = await import('../src/services/traefik/dispatcherTls/consistencyGuards.js');
const app = express(); app.use(express.json());
app.use((req, _res, next) => { (req as unknown as { session: Row }).session = { user: { id: 'u1', role: 'ADMIN' } }; next(); });
app.use('/domains', (await import('../src/routes/domains/assignment.js')).default);
app.use('/domains', (await import('../src/routes/domains/domains.js')).default);
app.use('/traefik', (await import('../src/routes/traefik/waf.js')).default);
app.use('/traefik', (await import('../src/routes/traefik/instanceMutations.js')).default);

beforeEach(() => {
  domainUpdate.mockClear(); instanceUpdate.mockClear();
  state.domain = { id: 'd1', name: 'app.example.test', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' };
  state.instance = { id: 'disp', name: 'beta', role: 'DISPATCHER', parentId: 'master', wafEnabled: false, children: [], entryPoints: [] };
  state.terminating = []; state.wished = [];
});

describe('WAF enabled on a Dispatcher that terminates domains itself → refused, domains named', () => {
  // Brique 4: the WAF is enabled PER DOMAIN — the Dispatcher-level routes refuse (WAF_PER_DOMAIN), never silently;
  // this guard (wafEnableRefusal) now protects PUT /domains/:id/waf (tests/waf-per-domain.test.ts).
  it('PATCH /instances/:id/waf/settings → 409 WAF_PER_DOMAIN, nothing written (with or without terminating domains)', async () => {
    state.terminating = [{ name: 'app.example.test' }];
    expect((await request(app).patch('/traefik/instances/disp/waf/settings').send({ wafEnabled: true }).expect(409)).body.code).toBe('WAF_PER_DOMAIN');
    state.terminating = [];
    expect((await request(app).patch('/traefik/instances/disp/waf/settings').send({ wafEnabled: true }).expect(409)).body.code).toBe('WAF_PER_DOMAIN');
    expect(instanceUpdate).not.toHaveBeenCalled();
  });
  it('PUT /instances/:id (instance form) with a WAF change → 409 WAF_PER_DOMAIN; the same value is no change', async () => {
    expect((await request(app).put('/traefik/instances/disp').send({ wafEnabled: true }).expect(409)).body.code).toBe('WAF_PER_DOMAIN');
    expect(instanceUpdate).not.toHaveBeenCalled();
    await request(app).put('/traefik/instances/disp').send({ wafEnabled: false, name: 'beta' }).expect(200);
    expect(instanceUpdate).toHaveBeenCalled();
  });
  it('the guard counts a handover still active at the Dispatcher', async () => {
    state.terminating = [{ name: 'b.example.test' }, { name: 'a.example.test' }];
    expect(await wafEnableRefusal('disp')).toMatchObject({ domains: ['b.example.test', 'a.example.test'] });
    state.terminating = [];
    expect(await wafEnableRefusal('disp')).toBeNull();
  });
});

describe('reassigning a Dispatcher-terminated domain → validated like an update', () => {
  it('to the Master → 400 TERMINATION_INVALID_AFTER_ASSIGN, nothing written', async () => {
    state.domain.tlsTermination = 'DISPATCHER';
    state.instance = { id: 'master', name: 'm', role: 'MASTER', parentId: null, wafEnabled: false };
    const r = await request(app).patch('/domains/d1/assign').send({ traefikId: '11111111-1111-4111-8111-111111111111' }).expect(400);
    expect(r.body.code).toBe('TERMINATION_INVALID_AFTER_ASSIGN');
    expect(r.body.error).toMatch(/Dispatcher behind a Master/);
    expect(domainUpdate).not.toHaveBeenCalled();
  });
  it('to a Dispatcher behind a WAF → 400; a Master-terminated domain moves freely', async () => {
    state.domain.tlsTermination = 'DISPATCHER';
    state.instance.wafEnabled = true;
    expect((await request(app).patch('/domains/d1/assign').send({ traefikId: '22222222-2222-4222-8222-222222222222' }).expect(400)).body.error).toMatch(/behind a WAF/);
    state.domain.tlsTermination = 'MASTER';
    await request(app).patch('/domains/d1/assign').send({ traefikId: '22222222-2222-4222-8222-222222222222' }).expect(200);
    expect(domainUpdate).toHaveBeenCalledTimes(1);
  });
});

describe('custody without a Dispatcher termination → refused, never stored', () => {
  it('PUT /domains/:id with CENTRAL while terminating on the Master → 400, nothing written', async () => {
    const r = await request(app).put('/domains/d1').send({ dispatcherCustody: 'CENTRAL' }).expect(400);
    expect(r.body.error).toMatch(/custody only applies/);
    expect(domainUpdate).not.toHaveBeenCalled();
  });
  it('back to the Master (handover done) → stored ISOLATED, not the stale CENTRAL', async () => {
    state.domain = { ...state.domain, tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' };
    // A termination change schedules the handover pass (2 s timer + dynamic import): faked and purged here, so it
    // never runs after this file — in an in-band run (CI) its late import() crashed the whole Jest process.
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'Date', 'hrtime', 'performance'] });
    try {
      await request(app).put('/domains/d1').send({ tlsTermination: 'MASTER' }).expect(200);
      expect(domainUpdate.mock.calls[0][0].data.dispatcherCustody).toBe('ISOLATED');
    } finally { jest.clearAllTimers(); jest.useRealTimers(); }
  });
  it('custodyDecision keeps the custody while the Dispatcher still terminates (handover back pending)', () => {
    expect(custodyDecision({ tlsTermination: 'MASTER', tlsTerminationActive: 'DISPATCHER', requested: undefined, stored: 'CENTRAL' })).toEqual({ ok: true, custody: 'CENTRAL' });
    expect(custodyDecision({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER', requested: 'CENTRAL', stored: 'ISOLATED' })).toEqual({ ok: true, custody: 'CENTRAL' });
    expect(custodyDecision({ tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', requested: undefined, stored: 'CENTRAL' })).toEqual({ ok: true, custody: 'ISOLATED' });
    expect(custodyDecision({ tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', requested: 'CENTRAL', stored: 'ISOLATED' }).ok).toBe(false);
  });
});

describe('lot 2-bis — role / parent change of a Dispatcher terminating domains → refused, domains named', () => {
  const wished = (name: string) => ({ id: `id-${name}`, name, tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD' });
  beforeEach(() => { process.env.EXP02_WILDCARD_ISSUER = '1'; });
  afterEach(() => { delete process.env.EXP02_WILDCARD_ISSUER; });
  it('detached from its Master (parentId → null) → 409 DISPATCHER_ROLE_TERMINATION_CONFLICT with each domain and its reason, nothing written', async () => {
    state.wished = [wished('a.example.test'), wished('b.example.test')];
    const r = await request(app).put('/traefik/instances/disp').send({ parentId: null }).expect(409);
    expect(r.body.code).toBe('DISPATCHER_ROLE_TERMINATION_CONFLICT');
    expect(r.body.domains.map((d: Row) => d.name)).toEqual(['a.example.test', 'b.example.test']);
    expect(r.body.domains[0].reason).toMatch(/Dispatcher behind a Master/);
    expect(instanceUpdate).not.toHaveBeenCalled();
  });
  it('turned into a Master → 409 too', async () => {
    state.instance.parentId = null; state.instance.role = 'DISPATCHER';
    state.wished = [wished('a.example.test')];
    await request(app).put('/traefik/instances/disp').send({ role: 'MASTER' }).expect(409);
    expect(instanceUpdate).not.toHaveBeenCalled();
  });
  it('no domain at the Dispatcher (all on the Master) → the change goes through; moving under another Master keeps them eligible', async () => {
    await request(app).put('/traefik/instances/disp').send({ parentId: null }).expect(200);
    expect(instanceUpdate).toHaveBeenCalledTimes(1);
    state.wished = [wished('a.example.test')];
    const { roleChangeRefusal } = await import('../src/services/traefik/dispatcherTls/consistencyGuards.js');
    expect(await roleChangeRefusal('disp', { role: 'DISPATCHER', parentId: 'other-master', wafEnabled: false })).toBeNull();
  });
});
