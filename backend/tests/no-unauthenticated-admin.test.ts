// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Part C — there is no unauthenticated administrator path any more: in plain local development
 * (NODE_ENV=development, Keycloak off) a request without a session is a 401 on the protected routes, and
 * /auth/login without Keycloak sends to the local sign-in — no user created, no session handed out.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const created: unknown[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { user: { findFirst: async () => null, findUnique: async () => null, create: async (a: unknown) => { created.push(a); return a; }, update: async () => ({}) } } }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE' }, AuditCategory: { AUTH: 'AUTH' } }));
jest.unstable_mockModule('../src/services/setupService.js', () => ({ needsSetup: async () => false }));
jest.unstable_mockModule('../src/services/emergencyAccess.js', () => ({ attemptEmergencyLogin: async () => ({ success: false, error: 'no' }) }));

process.env.NODE_ENV = 'development';
process.env.KEYCLOAK_ENABLED = 'false';
const { devModeAuth } = await import('../src/middleware/auth.js');
const authRoutes = (await import('../src/routes/auth.js')).default;

function app(session: Record<string, unknown>, mount: (a: express.Express) => void) {
  const a = express();
  a.use((req, _res, next) => { Object.defineProperty(req, 'session', { value: session, configurable: true }); next(); });
  mount(a);
  return a;
}

describe('part C — no unauthenticated administrator', () => {
  it('local dev, Keycloak off, no session → 401 on a protected route (never an auto-created ADMIN)', async () => {
    const session: Record<string, unknown> = {};
    await request(app(session, (a) => a.get('/api/x', devModeAuth, (_q, r) => { r.json({ reached: true }); }))).get('/api/x').expect(401);
    expect([session.user, created.length]).toEqual([undefined, 0]);
  });
  it('/auth/login without Keycloak → the local sign-in page, no user created, no session', async () => {
    const session: Record<string, unknown> = { save: (cb: () => void) => cb(), regenerate: (cb: () => void) => cb() };
    const res = await request(app(session, (a) => a.use('/auth', authRoutes))).get('/auth/login').expect(302);
    expect(res.headers.location).toMatch(/\/login\?error=auth_not_configured$/);
    expect([session.user, created.length]).toEqual([undefined, 0]);
  });
});
