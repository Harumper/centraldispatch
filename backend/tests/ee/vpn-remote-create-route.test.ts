// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN — creation of a remote backend: an invalid machine name answers WHY (code + reason), never
 * a bare 400; a valid one creates the backend (pending) and nothing else — the link-based
 * enrollment (design A: relaunch route, enrollment link, `enrollment` option) is gone.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const enrollRemote = jest.fn(async () => ({ backend: { id: 'b1', name: 'nas', host: '10.88.0.2' } }));
jest.unstable_mockModule('../../src/ee/vpn/remoteBackendService.js', () => ({ default: { enroll: enrollRemote }, RemoteBackendError: class extends Error {} }));
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), requireRole: () => (_q: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { SYSTEM: 'S' } }));

const remoteRoutes = (await import('../../src/ee/vpn/remoteBackendRoutes.js')).default;
const app = express();
app.use(express.json());
app.use('/api/vpn/backends', remoteRoutes);

describe('POST /api/vpn/backends', () => {
  it('an invalid name answers WHY (code INVALID_NAME + reason), never a bare 400', async () => {
    for (const [name, reason] of [['', 'EMPTY'], ['-nas', 'BAD_START'], ['nas site', 'BAD_CHARS'], ['nas/b', 'BAD_CHARS'], ['a'.repeat(64), 'TOO_LONG']]) {
      const r = await request(app).post('/api/vpn/backends').send({ name }).expect(400);
      expect(r.body).toMatchObject({ code: 'INVALID_NAME', field: 'name', reason });
      expect(r.body.error).toMatch(/^Invalid name — /);
    }
    expect(enrollRemote).not.toHaveBeenCalled();
  });
  it('a valid name creates the backend only (no enrollment link in the response)', async () => {
    const r = await request(app).post('/api/vpn/backends').send({ name: 'nas-b' }).expect(201);
    expect(r.body).toEqual({ backend: { id: 'b1', name: 'nas', host: '10.88.0.2' } });
    expect(enrollRemote).toHaveBeenLastCalledWith({ name: 'nas-b' });
  });
  it('the link-based enrollment is gone: no `enrollment` option, no relaunch route', async () => {
    await request(app).post('/api/vpn/backends').send({ name: 'nas-c', enrollment: 'link' }).expect(400);
    await request(app).post('/api/vpn/backends/b1/enrollment').expect(404);
  });
});
