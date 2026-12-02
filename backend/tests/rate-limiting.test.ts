// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Rate-limit recalibration (canvas lockout fix): read polling has its own high guard and
 * never consumes the write budget; the strict write budget never touches reads; the
 * availability endpoints (health, auth/check, auth/providers, setup/status) are NEVER
 * limited; 429 bodies carry code RATE_LIMITED so the client says "slow down", not "down".
 */
import { describe, it, expect } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { createAppLimiters, NEVER_LIMITED, isReadMethod } from '../src/middleware/rateLimiting.js';

function appWith(opts: { readMax?: number; writeMax?: number }) {
  const { readLimiter, writeLimiter } = createAppLimiters({ windowMs: 60_000, ...opts });
  const app = express();
  app.use(readLimiter); app.use(writeLimiter);
  app.all(/.*/, (_req, res) => { res.json({ ok: true }); });
  return app;
}

describe('read/write split', () => {
  it('canvas-style GET polling beyond the WRITE budget stays 200 (reads never consume it), then its own guard kicks in', async () => {
    const app = appWith({ readMax: 5, writeMax: 2 });
    for (let i = 0; i < 5; i++) await request(app).get('/api/traefik/instances/x/stats').expect(200);
    const r = await request(app).get('/api/traefik/instances/x/stats').expect(429);
    expect(r.body.code).toBe('RATE_LIMITED');
    // The read storm consumed NOTHING of the write budget:
    await request(app).post('/api/domains').expect(200);
    await request(app).post('/api/domains').expect(200);
    await request(app).post('/api/domains').expect(429);
  });
  it('a mutation flood never blocks reads', async () => {
    const app = appWith({ readMax: 50, writeMax: 2 });
    await request(app).post('/api/traefik/instances').expect(200);
    await request(app).delete('/api/domains/d1').expect(200);
    await request(app).put('/api/services/s1').expect(429);
    await request(app).get('/api/domains').expect(200); // reads unaffected
  });
  it('availability endpoints are NEVER limited, even under a full read storm', async () => {
    const app = appWith({ readMax: 1, writeMax: 1 });
    await request(app).get('/api/services').expect(200);
    await request(app).get('/api/services').expect(429); // read budget gone
    for (const path of ['/api/health', '/api/auth/check', '/api/auth/me', '/api/auth/providers', '/api/setup/status']) {
      await request(app).get(path).expect(200);
      await request(app).get(path).expect(200); // repeatedly
    }
  });
  it('predicates: methods and the availability list', () => {
    for (const m of ['GET', 'HEAD', 'OPTIONS']) expect(isReadMethod(m)).toBe(true);
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(isReadMethod(m)).toBe(false);
    expect(NEVER_LIMITED.has('/api/auth/check')).toBe(true);
    expect(NEVER_LIMITED.has('/api/auth/login/local')).toBe(false); // login stays limitable
  });
});
