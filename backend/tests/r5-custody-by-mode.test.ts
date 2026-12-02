// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot R5 — a Dispatcher's custody is DEDUCED from the certificate mode (custodyByMode.ts), applied by the domain update
 * BEFORE validateTermination / custodyDecision (both untouched): DNS_WILDCARD → CENTRAL (cd-certs issues, its files),
 * HTTP_PER_HOST → ISOLATED (the Dispatcher's own HTTP-01). The « wildcard without broker » hole is closed: a wildcard
 * domain can no longer reach the Dispatcher as ISOLATED (it fell back to HTTP-01 and never got its certificate); with
 * the issuer off (EXP02_WILDCARD_ISSUER) it is refused, said — never silently broken. A contradicting custody → refused
 * by name; a Master-terminated domain keeps the existing rule (ISOLATED, the neutral value).
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, any>;
const pass = () => (_r: unknown, _s: unknown, next: () => void) => next();
const state = { domain: {} as Row, instance: {} as Row, terminating: [] as Row[], wished: [] as Row[], source: 'CD_FILES' };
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
  appSettings: { findUnique: async () => ({ masterTlsSource: state.source, acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' }) }, // the test env's CERTS_ACME_DIRECTORY is staging
  issuedCertificate: { count: async () => 0 },
  $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { DOMAIN: 'DOMAIN', TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({ applied: true }), markConfigDirty: async () => {} } }));
jest.unstable_mockModule('../src/services/wafService.js', () => ({ default: { deploy: async () => ({}) } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: pass, accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/services/dns/localZoneMarker.js', () => ({ localZoneNames: async () => new Set(), withLocalZone: (d: unknown) => d }));

const { custodyByMode, deducedCustody } = await import('../src/services/traefik/custodyByMode.js');
const app = express(); app.use(express.json());
app.use((req, _res, next) => { (req as unknown as { session: Row }).session = { user: { id: 'u1', role: 'ADMIN' } }; next(); });
app.use('/domains', (await import('../src/routes/domains/assignment.js')).default);
app.use('/domains', (await import('../src/routes/domains/domains.js')).default);

beforeEach(() => {
  domainUpdate.mockClear(); instanceUpdate.mockClear();
  state.domain = { id: 'd1', name: 'app.example.test', traefikId: 'disp', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED' };
  state.instance = { id: 'disp', name: 'beta', role: 'DISPATCHER', parentId: 'master', wafEnabled: false, children: [], entryPoints: [] };
  state.terminating = []; state.wished = []; state.source = 'CD_FILES'; process.env.EXP02_WILDCARD_ISSUER = '1';
});
afterEach(() => { delete process.env.EXP02_WILDCARD_ISSUER; });
/** A termination change schedules the handover pass (2 s timer + dynamic import): faked and purged (see t1-termination-consistency). */
async function put(body: Row, status: number) {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'Date', 'hrtime', 'performance'] });
  try { return await request(app).put('/domains/d1').send(body).expect(status); } finally { jest.clearAllTimers(); jest.useRealTimers(); }
}


describe('lot R5 — the custody deduced from the certificate mode', () => {
  it('pure: DNS_WILDCARD → CENTRAL, HTTP_PER_HOST → ISOLATED; no deduction off the Dispatcher; a contradiction refused by name', () => {
    expect([deducedCustody('DNS_WILDCARD'), deducedCustody('HTTP_PER_HOST')]).toEqual(['CENTRAL', 'ISOLATED']);
    expect(custodyByMode({ tlsTermination: 'MASTER', certMode: 'DNS_WILDCARD', requested: 'CENTRAL' })).toEqual({ ok: true });
    expect(custodyByMode({ tlsTermination: 'DISPATCHER', certMode: 'DNS_WILDCARD' })).toEqual({ ok: true, custody: 'CENTRAL' });
    expect(custodyByMode({ tlsTermination: 'DISPATCHER', certMode: 'DNS_WILDCARD', requested: 'ISOLATED' })).toMatchObject({ ok: false, code: 'CUSTODY_DEDUCED' });
    expect(custodyByMode({ tlsTermination: 'DISPATCHER', certMode: 'HTTP_PER_HOST', requested: 'CENTRAL' })).toMatchObject({ ok: false, code: 'CUSTODY_DEDUCED' });
  });

  it('a wildcard domain handed to its Dispatcher → stored CENTRAL (never ISOLATED, which fell back to HTTP-01)', async () => {
    await put({ tlsTermination: 'DISPATCHER' }, 200);
    expect(domainUpdate.mock.calls[0][0].data).toMatchObject({ tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' });
  });

  it('the issuer off: refused, said (CENTRAL needs the socle) — never stored as a broken ISOLATED', async () => {
    delete process.env.EXP02_WILDCARD_ISSUER;
    const r = await put({ tlsTermination: 'DISPATCHER' }, 400);
    expect(r.body.error).toMatch(/CENTRAL custody needs the certificate socle/);
    expect(domainUpdate).not.toHaveBeenCalled();
  });

  it('a stale client still sending ISOLATED for a wildcard domain → 400 CUSTODY_DEDUCED, nothing written', async () => {
    const r = await put({ tlsTermination: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }, 400);
    expect(r.body.code).toBe('CUSTODY_DEDUCED');
    expect(domainUpdate).not.toHaveBeenCalled();
  });

  it('a per-host domain handed to its Dispatcher → stored ISOLATED (its own HTTP-01)', async () => {
    state.domain = { ...state.domain, certMode: 'HTTP_PER_HOST' };
    await put({ tlsTermination: 'DISPATCHER' }, 200);
    expect(domainUpdate.mock.calls[0][0].data.dispatcherCustody).toBe('ISOLATED');
  });

  it('the mode changed on a Dispatcher-terminated domain → the custody follows it', async () => {
    state.domain = { ...state.domain, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', certMode: 'HTTP_PER_HOST', dispatcherCustody: 'ISOLATED' };
    await put({ certMode: 'DNS_WILDCARD' }, 200);
    expect(domainUpdate.mock.calls[0][0].data.dispatcherCustody).toBe('CENTRAL');
  });

  it('a Master-terminated domain: no deduction — the existing rule keeps the neutral ISOLATED', async () => {
    await put({ wwwRedirect: 'NONE' }, 200);
    expect(domainUpdate.mock.calls[0][0].data.dispatcherCustody).toBe('ISOLATED');
  });
});
