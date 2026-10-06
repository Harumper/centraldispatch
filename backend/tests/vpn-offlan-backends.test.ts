/**
 * VPN L3 — off-LAN backends: the connectivity test (machine joined + port answers on its
 * VPN IP, no ghost backend), creation with host = the machine's VPN IP (never typed),
 * the strict API, and the core guard on the managed host.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type N = { id: string; name: string; meshIp: string; status: string };
const nodes: Record<string, N> = {
  act: { id: '11111111-1111-4111-8111-111111111111', name: 'site-b', meshIp: '10.88.0.2', status: 'ACTIVE' },
  pen: { id: '22222222-2222-4222-8222-222222222222', name: 'site-c', meshIp: '10.88.0.3', status: 'PENDING' },
  rev: { id: '33333333-3333-4333-8333-333333333333', name: 'old', meshIp: '10.88.0.4', status: 'REVOKED' },
};
let backends: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  meshNode: { findUnique: async ({ where }: { where: { id: string } }) => Object.values(nodes).find((n) => n.id === where.id) ?? null },
  backend: {
    findUnique: async ({ where }: { where: { id?: string; host?: string; name?: string } }) =>
      backends.find((b) => (where.id ? b.id === where.id : where.host ? b.host === where.host : b.name === where.name)) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => { const b = { id: `b${backends.length + 1}`, ...data }; backends.push(b); return b; },
    update: async ({ data }: { data: Record<string, unknown> }) => ({ ...backends[0], ...data }),
  },
  auditLog: { create: async () => ({}) },
} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { SYSTEM: 'SYSTEM' } }));

const { default: offlan, OffLanError } = await import('../src/modules/vpn/offlanBackendService.js');
const routes = (await import('../src/modules/vpn/offlanBackendRoutes.js')).default;
const crud = (await import('../src/routes/backends/crud.js')).default;
const app = express(); app.use(express.json()); app.use('/vpnb', routes); app.use('/backends', crud);

beforeEach(() => { backends = []; });

describe('connectivity test', () => {
  const open = jest.fn(async () => ({ online: true, responseTime: 4 }));
  const closed = jest.fn(async () => ({ online: false, responseTime: null }));
  it('machine joined + port answers → reachable (port tested on the machine VPN IP)', async () => {
    const r = await offlan.test({ meshNodeId: nodes.act.id, port: 8080 }, open);
    expect(open).toHaveBeenCalledWith('10.88.0.2', 8080);
    expect(r).toEqual({ machine: { name: 'site-b', meshIp: '10.88.0.2', status: 'ACTIVE', joined: true }, port: { number: 8080, responds: true, responseTimeMs: 4 }, reachable: true });
  });
  it('port closed → « does not respond », not reachable (no ghost backend)', async () => {
    expect(await offlan.test({ meshNodeId: nodes.act.id, port: 9999 }, closed)).toMatchObject({ port: { responds: false }, reachable: false });
  });
  it('machine still pending → not joined, the port is not even probed', async () => {
    const probe = jest.fn(open);
    expect(await offlan.test({ meshNodeId: nodes.pen.id, port: 80 }, probe)).toMatchObject({ machine: { joined: false }, reachable: false });
    expect(probe).not.toHaveBeenCalled();
  });
  it('revoked machine → refused', async () => {
    await expect(offlan.test({ meshNodeId: nodes.rev.id, port: 80 })).rejects.toMatchObject({ code: 'MACHINE_REVOKED' });
  });
});

describe('creation', () => {
  it('host = the machine VPN IP, meshNodeId set', async () => {
    const b = await offlan.create({ meshNodeId: nodes.act.id, name: 'nas-site-b', tags: ['nas'] });
    expect(b).toMatchObject({ name: 'nas-site-b', host: '10.88.0.2', meshNodeId: nodes.act.id, tags: ['nas'], description: null });
  });
  it('refuses a pending machine, a second backend on the same machine (returns its id), a taken name', async () => {
    await expect(offlan.create({ meshNodeId: nodes.pen.id, name: 'x' })).rejects.toMatchObject({ code: 'MACHINE_NOT_ACTIVE' });
    const first = await offlan.create({ meshNodeId: nodes.act.id, name: 'nas' });
    await expect(offlan.create({ meshNodeId: nodes.act.id, name: 'other' })).rejects.toMatchObject({ code: 'BACKEND_EXISTS', backendId: first.id });
    backends = [{ id: 'z', name: 'taken', host: '10.0.20.5' }];
    await expect(offlan.create({ meshNodeId: nodes.act.id, name: 'taken' })).rejects.toBeInstanceOf(OffLanError);
  });
});

describe('API', () => {
  it('strict body: a typed host is rejected (the host is never typed for an off-LAN backend)', async () => {
    await request(app).post('/vpnb').send({ meshNodeId: nodes.act.id, name: 'x', host: '10.88.0.9' }).expect(400);
    await request(app).post('/vpnb/test').send({ meshNodeId: nodes.act.id, port: 70000 }).expect(400);
  });
  it('201 on creation; 409 with backendId when the machine already has its backend; 404 unknown machine', async () => {
    const r = await request(app).post('/vpnb').send({ meshNodeId: nodes.act.id, name: 'nas' }).expect(201);
    expect(r.body.host).toBe('10.88.0.2');
    expect((await request(app).post('/vpnb').send({ meshNodeId: nodes.act.id, name: 'b2' }).expect(409)).body).toMatchObject({ code: 'BACKEND_EXISTS', backendId: r.body.id });
    await request(app).post('/vpnb').send({ meshNodeId: '44444444-4444-4444-8444-444444444444', name: 'b3' }).expect(404);
  });
  it('core guard: the host of an off-LAN backend cannot be edited (409 HOST_MANAGED); its name can', async () => {
    backends = [{ id: 'b1', name: 'nas', host: '10.88.0.2', meshNodeId: nodes.act.id }];
    expect((await request(app).put('/backends/b1').send({ host: '10.0.20.5' }).expect(409)).body.code).toBe('HOST_MANAGED');
    await request(app).put('/backends/b1').send({ name: 'nas-renamed' }).expect(200);
  });
});
