// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN F1 — routes of the remote backend lifecycle, and the CORE guards that keep a remote
 * backend in the module's hands without importing it: delete → 409 (route), manual check →
 * 409 (route), the checkHost sweep skips remote backends (it would mark any IP reachable).
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

class RemoteBackendError extends Error { constructor(public code: string, public services?: unknown[]) { super(code); } }
class MachineError extends Error { constructor(public code: string) { super(code); } }
jest.unstable_mockModule('../../src/ee/vpn/remoteBackendService.js', () => ({
  RemoteBackendError,
  default: {
    enroll: async ({ name }: { name: string }) => { if (name === 'nope') throw new MachineError('NO_ENDPOINT'); return { backend: { id: 'b1', name, host: '10.88.0.2' } }; },
    state: async (id: string) => { if (id === 'lan') throw new RemoteBackendError('NOT_REMOTE'); return { backendId: id, state: 'PENDING' }; },
    check: async (id: string) => ({ backendId: id, state: 'ACTIVE' }),
    test: async () => ({ joined: true, reachable: true }),
    cut: async (id: string) => ({ backendId: id, state: 'REVOKED' }),
    remove: async (id: string) => { if (id !== 'free') throw new RemoteBackendError('HAS_SERVICES', [{ id: 's1', name: 'files (:8080)' }]); },
  },
}));
jest.unstable_mockModule('../../src/ee/vpn/machineService.js', () => ({ MachineError }));
type Mw = (r: { headers: Record<string, string | undefined> }, s: { status: (n: number) => { json: (b: unknown) => void } }, next: () => void) => void;
const roleRank: Record<string, number> = { VIEWER: 0, OPERATOR: 1, ADMIN: 2 };
/** requireRole double: the test picks the caller's role with the x-role header (default ADMIN). */
const requireRole = (min: string): Mw => (r, s, next) => ((roleRank[r.headers['x-role'] ?? 'ADMIN'] ?? 0) >= roleRank[min] ? next() : s.status(403).json({ code: 'FORBIDDEN' }));
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), requireRole, accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
class ThrowawayError extends Error { constructor(public code: string) { super(code); } }
jest.unstable_mockModule('../../src/ee/vpn/throwawayService.js', () => ({
  ThrowawayError,
  default: { mint: async (id: string) => { if (id === 'full') throw new ThrowawayError('PENDING_POOL_FULL'); return { sessionId: 's1', nodeName: 'nas', pendingIp: '10.88.255.254', expiresAt: new Date(), nonce: 'n'.repeat(43), caCert: 'CA', cert: 'C', key: 'K', lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242', enrollPort: 4243 }; } },
}));
jest.unstable_mockModule('../../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { SYSTEM: 'SYSTEM' } }));

const rows: Record<string, Record<string, unknown>> = {
  remote: { id: 'remote', name: 'nas', host: '10.88.0.2', meshNodeId: 'n1', services: [] },
  lan: { id: 'lan', name: 'nas-lan', host: '10.0.20.5', meshNodeId: null, services: [] },
  'lan-used': { id: 'lan-used', name: 'web-lan', host: '10.0.20.6', meshNodeId: null, services: [{ port: 8080, service: { id: 's9', name: 'site' } }] },
};
const sweepWhere: unknown[] = [];
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: {
  backend: {
    findUnique: async ({ where }: { where: { id: string } }) => rows[where.id] ?? null,
    findMany: async ({ where }: { where?: unknown }) => { sweepWhere.push(where); return []; },
    delete: async () => ({}),
    update: async ({ where }: { where: { id: string } }) => rows[where.id],
  },
  auditLog: { create: async () => ({}) },
} }));

const remoteRoutes = (await import('../../src/ee/vpn/remoteBackendRoutes.js')).default;
const crud = (await import('../../src/routes/backends/crud.js')).default;
const actions = (await import('../../src/routes/backends/actions.js')).default;
const { runBackendReachabilitySweep } = await import('../../src/services/backendReachability.js');
const app = express(); app.use(express.json());
app.use('/vpnb', remoteRoutes); app.use('/backends', actions); app.use('/backends', crud);

describe('/api/vpn/backends', () => {
  it('throwaway session: ADMIN only, 201 no-store; a full pending pool is 503', async () => {
    await request(app).post('/vpnb/remote/throwaway').set('x-role', 'OPERATOR').expect(403);
    const r = await request(app).post('/vpnb/remote/throwaway').expect(201);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({ sessionId: 's1', pendingIp: '10.88.255.254', command: expect.stringMatching(/\| sudo sh$/), script: expect.stringContaining('#!/bin/sh') });
    expect((await request(app).post('/vpnb/full/throwaway').expect(503)).body.code).toBe('PENDING_POOL_FULL');
  });
  it('enroll: 201 + the pending backend; strict body (a typed host is refused)', async () => {
    const r = await request(app).post('/vpnb').send({ name: 'nas' }).expect(201);
    expect(r.body).toEqual({ backend: { id: 'b1', name: 'nas', host: '10.88.0.2' } });
    await request(app).post('/vpnb').send({ name: 'nas', host: '10.88.0.9' }).expect(400);
    await request(app).post('/vpnb').send({ name: 'has space' }).expect(400);
  });
  it('error codes → HTTP: VPN not ready 409, not remote 409, services attached 409 with the hint', async () => {
    expect((await request(app).post('/vpnb').send({ name: 'nope' }).expect(409)).body.code).toBe('NO_ENDPOINT');
    expect((await request(app).get('/vpnb/lan').expect(409)).body.code).toBe('NOT_REMOTE');
    const del = await request(app).delete('/vpnb/remote').expect(409);
    expect(del.body).toMatchObject({ code: 'HAS_SERVICES', services: [{ name: 'files (:8080)' }], hint: expect.stringContaining('cut its VPN access') });
    expect(del.body.uninstallCommands).toBeUndefined(); // refused → NO uninstall commands (the machine must keep Nebula)
  });
  it('delete succeeded (revoked + deleted) → only then the uninstall commands', async () => {
    const r = await request(app).delete('/vpnb/free').expect(200);
    expect(r.body).toEqual({ message: 'Remote backend deleted', uninstallCommands: ['sudo systemctl disable --now nebula', 'sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service', 'sudo systemctl daemon-reload'] });
  });
  it('state / check / cut / port test', async () => {
    expect((await request(app).get('/vpnb/remote').expect(200)).body.state).toBe('PENDING');
    expect((await request(app).post('/vpnb/remote/check').expect(200)).body.state).toBe('ACTIVE');
    expect((await request(app).post('/vpnb/remote/cut').expect(200)).body.state).toBe('REVOKED');
    await request(app).post('/vpnb/remote/test').send({ port: 8080 }).expect(200);
    await request(app).post('/vpnb/remote/test').send({ port: 0 }).expect(400);
  });
});

describe('core guards (no import of the module)', () => {
  it('DELETE /api/backends/:id on a remote backend → 409 pointing at the module route; a LAN one is deleted', async () => {
    const r = await request(app).delete('/backends/remote').expect(409);
    expect(r.body).toEqual({ error: expect.any(String), code: 'REMOTE_BACKEND', route: '/api/vpn/backends/remote' });
    await request(app).delete('/backends/lan').expect(200);
  });
  it('DELETE /api/backends/:id on a LAN backend still used by a service → 409 listing the services (same guard as remote)', async () => {
    const r = await request(app).delete('/backends/lan-used').expect(409);
    expect(JSON.stringify(r.body)).toContain('site (:8080)');
  });
  it('manual check on a remote backend → 409 to the module check (checkHost is IP-blind)', async () => {
    expect((await request(app).post('/backends/remote/check').expect(409)).body).toMatchObject({ code: 'REMOTE_BACKEND', route: '/api/vpn/backends/remote/check' });
  });
  it('the checkHost sweep only covers LAN backends', async () => {
    await runBackendReachabilitySweep({ check: async () => ({ reachable: true }), now: () => new Date() });
    expect(sweepWhere.at(-1)).toEqual({ meshNodeId: null });
  });
});
