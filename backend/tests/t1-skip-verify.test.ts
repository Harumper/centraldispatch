// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 1 lot 2-bis — insecureSkipVerify only acts on https backends. With none, it is never stored true:
 * normalized to false on save (and after a junction change), an explicit `true` refused (400). With AT LEAST
 * one https backend the flag is meaningful (one flag per service) and kept.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, any>;
const state = { service: {} as Row, junctions: [] as Row[] };
const serviceCreate = jest.fn(async (a: { data: Row }) => ({ id: 's-new', ...a.data, backends: [] }));
const createMany = jest.fn(async (_a: { data: Row[] }) => ({ count: 1 }));
const serviceUpdate = jest.fn(async (a: { data: Row }) => ({ ...state.service, ...a.data, backends: state.junctions }));
const db = {
  service: {
    create: serviceCreate, update: serviceUpdate,
    findUnique: async () => ({ ...state.service, backends: state.junctions }),
  },
  serviceBackend: {
    findUnique: async () => ({ serviceId: 's1' }),
    update: async (a: { where: { id: string }; data: Row }) => { const j = state.junctions.find((x) => x.id === a.where.id)!; Object.assign(j, a.data); return j; },
    delete: async (a: { where: { id: string } }) => { state.junctions = state.junctions.filter((x) => x.id !== a.where.id); return {}; },
    count: async () => state.junctions.length,
    deleteMany: async () => ({}), createMany,
  },
  route: { findMany: async () => [] },
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { SERVICE: 'SERVICE' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({ applied: true }) } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({
  normalizeBackends: async (items: Row[]) => items.map((b) => ({ backendId: 'b1', port: b.port ?? 80, protocol: b.protocol ?? 'http', weight: 1 })),
  cleanupOrphanEphemeralBackends: async () => 0,
}));

const { skipVerifyDecision } = await import('../src/services/traefik/dispatcherTls/consistencyGuards.js');
const app = express(); app.use(express.json());
app.use((req, _res, next) => { (req as unknown as { session: Row }).session = { user: { id: 'u1', role: 'ADMIN' } }; next(); });
app.use('/services', (await import('../src/routes/services/crud.js')).default);
app.use('/services', (await import('../src/routes/services/backends.js')).default);

const BACKEND = '33333333-3333-4333-8333-333333333333';
beforeEach(() => {
  serviceCreate.mockClear(); serviceUpdate.mockClear(); createMany.mockClear();
  state.service = { id: 's1', name: 'alpha', insecureSkipVerify: true };
  state.junctions = [{ id: 'j1', protocol: 'http', port: 80 }, { id: 'j2', protocol: 'https', port: 443 }];
});

describe('create', () => {
  it('explicit skip-verify with no https backend → 400, nothing created', async () => {
    const r = await request(app).post('/services').send({ name: 'svc', insecureSkipVerify: true, backends: [{ backendId: BACKEND, port: 80, protocol: 'http' }] }).expect(400);
    expect(r.body.error).toMatch(/only applies to https backends/);
    expect(serviceCreate).not.toHaveBeenCalled();
  });
  it('with an https backend → kept true', async () => {
    await request(app).post('/services').send({ name: 'svc', insecureSkipVerify: true, backends: [{ backendId: BACKEND, port: 443, protocol: 'https' }] }).expect(201);
    expect(serviceCreate.mock.calls[0][0].data.insecureSkipVerify).toBe(true);
  });
});

describe('update', () => {
  it('ONE https backend among several → the stored flag is kept untouched', async () => {
    await request(app).put('/services/s1').send({ name: 'alpha-2' }).expect(200);
    expect(serviceUpdate.mock.calls[0][0].data.insecureSkipVerify).toBe(true);
  });
  it('no https backend left → a stale true is normalized to false on save', async () => {
    state.junctions = [{ id: 'j1', protocol: 'http', port: 80 }];
    await request(app).put('/services/s1').send({ name: 'alpha-2' }).expect(200);
    expect(serviceUpdate.mock.calls[0][0].data.insecureSkipVerify).toBe(false);
  });
  it('backends replaced by http-only ones in the same request + explicit true → 400, nothing written', async () => {
    const r = await request(app).put('/services/s1').send({ insecureSkipVerify: true, backends: [{ backendId: BACKEND, port: 80, protocol: 'http' }] }).expect(400);
    expect(r.body.error).toMatch(/only applies to https backends/);
    expect(serviceUpdate).not.toHaveBeenCalled();
  });
});

describe('junction changes', () => {
  it('the last https junction turned http → the flag is reset to false', async () => {
    await request(app).put('/services/s1/backends/j2').send({ protocol: 'http' }).expect(200);
    expect(serviceUpdate).toHaveBeenCalledWith({ where: { id: 's1' }, data: { insecureSkipVerify: false } });
  });
  it('the https junction removed → reset; an http junction removed while https remains → untouched', async () => {
    await request(app).delete('/services/s1/backends/j1').expect(200);
    expect(serviceUpdate).not.toHaveBeenCalled();
    await request(app).delete('/services/s1/backends/j2').expect(400); // last junction: refused by the existing rule
    state.junctions = [{ id: 'j1', protocol: 'http' }, { id: 'j2', protocol: 'https' }];
    await request(app).delete('/services/s1/backends/j2').expect(200);
    expect(serviceUpdate).toHaveBeenCalledWith({ where: { id: 's1' }, data: { insecureSkipVerify: false } });
  });
});

describe('skipVerifyDecision', () => {
  it('https present (any case) → requested ?? stored; none → false, explicit true refused', () => {
    expect(skipVerifyDecision({ requested: undefined, stored: true, protocols: ['http', 'HTTPS'] })).toEqual({ ok: true, value: true });
    expect(skipVerifyDecision({ requested: false, stored: true, protocols: ['https'] })).toEqual({ ok: true, value: false });
    expect(skipVerifyDecision({ requested: undefined, stored: true, protocols: ['http', 'h2c'] })).toEqual({ ok: true, value: false });
    expect(skipVerifyDecision({ requested: true, stored: false, protocols: ['http'] }).ok).toBe(false);
  });
});

describe('brique 3 — the strict verification survives a junction replacement', () => {
  it('saving the backends keeps the service\'s serverName + anchor on its https rows (a silent fallback = a broken route)', async () => {
    state.junctions = [{ id: 'j2', protocol: 'https', port: 443, verifyServerName: 'nas.internal', verifyAnchorId: 'anc' }];
    await request(app).put('/services/s1').send({ backends: [{ backendId: BACKEND, port: 8443, protocol: 'https' }, { backendId: BACKEND, port: 80, protocol: 'http' }] }).expect(200);
    expect(createMany.mock.calls[0][0].data).toEqual([
      { serviceId: 's1', backendId: 'b1', port: 8443, protocol: 'https', weight: 1, verifyServerName: 'nas.internal', verifyAnchorId: 'anc' },
      { serviceId: 's1', backendId: 'b1', port: 80, protocol: 'http', weight: 1 },
    ]);
  });
});
