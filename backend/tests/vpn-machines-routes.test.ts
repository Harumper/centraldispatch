/** VPN L2 — /api/vpn/machines: error codes → HTTP, strict name, the enrollment response is not cacheable. */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

class MachineError extends Error { constructor(public code: string) { super(code); } }
jest.unstable_mockModule('../src/modules/vpn/machineService.js', () => ({
  MachineError,
  default: {
    list: async () => [{ id: 'm1', name: 'srv-a', meshIp: '10.88.0.2', status: 'ACTIVE' }],
    enroll: async ({ name }: { name: string }) => { if (name === 'taken') throw new MachineError('NAME_TAKEN'); return { machine: { id: 'm2', name, meshIp: '10.88.0.3', status: 'PENDING' }, command: "echo 'x' | base64 -d | sh" }; },
    revoke: async (id: string) => { if (id === 'nope') throw new MachineError('NOT_FOUND'); return { machine: { id, status: 'REVOKED' }, uninstallCommand: 'u' }; },
    remove: async () => { throw new MachineError('NOT_REVOKED'); },
    check: async (id: string) => ({ id, status: 'PENDING' }),
  },
}));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { SYSTEM: 'SYSTEM' } }));

const routes = (await import('../src/modules/vpn/machineRoutes.js')).default;
const app = express(); app.use(express.json()); app.use('/m', routes);

describe('/api/vpn/machines', () => {
  it('POST: 201 with the one-time command, Cache-Control no-store', async () => {
    const r = await request(app).post('/m').send({ name: 'srv-b' }).expect(201);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.command).toContain('base64 -d');
  });
  it('POST: strict name (spaces, slash, empty, extra field) → 400; taken → 409', async () => {
    for (const body of [{ name: 'has space' }, { name: 'a/b' }, { name: '' }, { name: 'ok', ip: '10.88.0.9' }]) await request(app).post('/m').send(body).expect(400);
    expect((await request(app).post('/m').send({ name: 'taken' }).expect(409)).body.code).toBe('NAME_TAKEN');
  });
  it('revoke unknown → 404; delete a non-revoked → 409; check → 200', async () => {
    await request(app).post('/m/nope/revoke').expect(404);
    await request(app).delete('/m/m1').expect(409);
    await request(app).post('/m/m1/check').expect(200);
  });
});
