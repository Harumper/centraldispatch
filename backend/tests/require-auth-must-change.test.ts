// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Must-change-password is enforced by the server (Lot 4b): with a temporary password, every
 * protected call answers 403 PASSWORD_CHANGE_REQUIRED except POST /api/users/me/password.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

let dbUser: { status: string; mustChangePassword: boolean } | null = null;
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: { findUnique: async () => dbUser } } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ respondIfInactive: () => false }));

const { requireAuth, PASSWORD_CHANGE_REQUIRED } = await import('../src/middleware/auth.js');
const app = express();
app.use((req, _res, next) => { Object.defineProperty(req, 'session', { value: { user: { id: 'u1', email: 'u@example.test', dbUserId: 'u1', localAuth: req.headers['x-sso'] ? undefined : true } }, configurable: true }); next(); });
app.use('/api/users', requireAuth, (_req, res) => { res.json({ reached: true }); });
app.use('/api/traefik', requireAuth, (_req, res) => { res.json({ reached: true }); });

beforeEach(() => { dbUser = { status: 'ACTIVE', mustChangePassword: false }; });

describe('requireAuth + mustChangePassword', () => {
  it('normal account → every route reachable', async () => {
    expect((await request(app).get('/api/traefik/instances').expect(200)).body).toEqual({ reached: true });
  });
  it('temporary password → 403 PASSWORD_CHANGE_REQUIRED everywhere…', async () => {
    dbUser = { status: 'ACTIVE', mustChangePassword: true };
    for (const [m, p] of [['get', '/api/traefik/instances'], ['get', '/api/users/me'], ['post', '/api/users/u2/reset-password'], ['put', '/api/users/me/password']] as const) {
      const r = await request(app)[m](p).expect(403);
      expect(r.body.code).toBe(PASSWORD_CHANGE_REQUIRED);
    }
  });
  it('…except POST /api/users/me/password (query string ignored)', async () => {
    dbUser = { status: 'ACTIVE', mustChangePassword: true };
    await request(app).post('/api/users/me/password').expect(200);
    await request(app).post('/api/users/me/password?x=1').expect(200);
  });

  it('an SSO session of a linked account is NOT blocked by the temporary password (it does not use it)', async () => {
    dbUser = { status: 'ACTIVE', mustChangePassword: true };
    await request(app).get('/api/traefik/instances').set('x-sso', '1').expect(200);
  });
});
