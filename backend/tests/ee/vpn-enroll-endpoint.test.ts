// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN JIT — the PUBLIC enrollment endpoint and the admin enrollment routes: silent outside a
 * live window (the same plain 404 for unknown / expired / used / malformed — no oracle),
 * the script consumes nothing, the bundle is served once, rate-limited; an invalid machine
 * name answers WHY (code + reason), never a bare 400; relaunch returns a fresh window.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import rateLimit from 'express-rate-limit';

const LIVE = 'L'.repeat(43);
let used = false;
const node = { id: 'n1', name: 'nas', meshIp: '10.88.0.2', certFingerprint: null, status: 'PENDING' };
const live = jest.fn(async (t: unknown) => (t === LIVE && !used ? { id: 's1', baseUrl: 'https://cd.example.test', meshNode: node } : null));
const consume = jest.fn(async (t: unknown) => { const s = await live(t); if (s) used = true; return s; });
const issueBundle = jest.fn(async () => ({ caCert: 'CA', cert: 'CERT', key: 'KEY', config: 'cfg' }));
jest.unstable_mockModule('../../src/ee/vpn/enrollSession.js', () => ({ default: { live, consume } }));
jest.unstable_mockModule('../../src/ee/vpn/machineService.js', () => ({ default: { issueBundle }, MachineError: class extends Error {} }));
const enrollRemote = jest.fn(async (_b: unknown, baseUrl: string) => ({ backend: { id: 'b1', name: 'nas', host: '10.88.0.2' }, enrollment: { command: `curl … ${baseUrl}`, script: '#!/bin/sh', expiresAt: new Date() } }));
const relaunch = jest.fn(async () => ({ command: 'curl new', script: '#!/bin/sh', expiresAt: new Date() }));
jest.unstable_mockModule('../../src/ee/vpn/remoteBackendService.js', () => ({ default: { enroll: enrollRemote, relaunch }, RemoteBackendError: class extends Error {} }));
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), requireRole: () => (_q: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { SYSTEM: 'S' } }));

const { createEnrollRouter } = await import('../../src/ee/vpn/enrollRoutes.js');
const remoteRoutes = (await import('../../src/ee/vpn/remoteBackendRoutes.js')).default;

const publicApp = (limiter = rateLimit({ windowMs: 60_000, max: 1000 })) => {
  const app = express();
  app.use('/api/vpn/enroll', createEnrollRouter({ limiter }));
  return app;
};
beforeEach(() => { used = false; issueBundle.mockClear(); });

describe('public enrollment endpoint', () => {
  it('live window: serves the script as text/plain, no-store — and consumes nothing', async () => {
    const r = await request(publicApp()).get(`/api/vpn/enroll?token=${LIVE}`).expect(200);
    expect(r.headers['content-type']).toMatch(/^text\/plain/);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.text).toMatch(/^#!\/bin\/sh/);
    expect(r.text).toContain(`https://cd.example.test/api/vpn/enroll/bundle?token=${LIVE}`);
    await request(publicApp()).get(`/api/vpn/enroll?token=${LIVE}`).expect(200); // still live
    expect(issueBundle).not.toHaveBeenCalled();
  });
  it('the bundle is served ONCE; afterwards the link (script and bundle) is a plain 404', async () => {
    const app = publicApp();
    const b = await request(app).get(`/api/vpn/enroll/bundle?token=${LIVE}`).expect(200);
    expect(b.text).toContain("base64 -d > /etc/nebula/host.key");
    const again = await request(app).get(`/api/vpn/enroll/bundle?token=${LIVE}`).expect(404);
    const script = await request(app).get(`/api/vpn/enroll?token=${LIVE}`).expect(404);
    expect([again.text, script.text]).toEqual(['Not found\n', 'Not found\n']);
  });
  it('no oracle: unknown, malformed, missing token → the SAME 404 body', async () => {
    const bodies = await Promise.all(['?token=' + 'X'.repeat(43), '?token=short', '', '/bundle?token=nope', '/bundle']
      .map(async (q) => { const r = await request(publicApp()).get(`/api/vpn/enroll${q}`); return [r.status, r.text]; }));
    expect(new Set(bodies.map((b) => JSON.stringify(b)))).toEqual(new Set([JSON.stringify([404, 'Not found\n'])]));
  });
  it('rate-limited per IP', async () => {
    const app = publicApp(rateLimit({ windowMs: 60_000, max: 3 }));
    for (let i = 0; i < 3; i++) await request(app).get('/api/vpn/enroll?token=x').expect(404);
    await request(app).get('/api/vpn/enroll?token=x').expect(429);
  });
});

describe('admin enrollment routes', () => {
  const app = express();
  app.use(express.json());
  app.use('/api/vpn/backends', remoteRoutes);
  it('an invalid name answers WHY (code INVALID_NAME + reason), never a bare 400', async () => {
    for (const [name, reason] of [['', 'EMPTY'], ['-nas', 'BAD_START'], ['nas site', 'BAD_CHARS'], ['nas/b', 'BAD_CHARS'], ['a'.repeat(64), 'TOO_LONG']]) {
      const r = await request(app).post('/api/vpn/backends').send({ name }).expect(400);
      expect(r.body).toMatchObject({ code: 'INVALID_NAME', field: 'name', reason });
      expect(r.body.error).toMatch(/^Invalid name — /);
    }
    expect(enrollRemote).not.toHaveBeenCalled();
  });
  it('a valid name enrolls; the link base = the first HTTPS address among the admin\'s and FRONTEND_URL, else the admin\'s', async () => {
    const saved = process.env.FRONTEND_URL;
    const baseFor = async (origin: string, frontendUrl?: string) => {
      if (frontendUrl === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = frontendUrl;
      await request(app).post('/api/vpn/backends').set('Origin', origin).send({ name: 'nas-b' }).expect(201);
      return enrollRemote.mock.calls.at(-1)![1];
    };
    expect(await baseFor('https://cd.example.test', 'http://192.168.1.10:23001')).toBe('https://cd.example.test'); // compose default is LAN http
    expect(await baseFor('http://192.168.1.10:23001', 'https://cd.example.test/')).toBe('https://cd.example.test');
    expect(await baseFor('http://192.168.1.10:23001', 'http://192.168.1.10:23001')).toBe('http://192.168.1.10:23001'); // the wizard warns
    expect(await baseFor('https://admin.example.test')).toBe('https://admin.example.test');
    if (saved === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = saved;
  });
  it('relaunch returns a fresh window, no-store', async () => {
    const r = await request(app).post('/api/vpn/backends/b1/enrollment').expect(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.command).toBe('curl new');
  });
});
