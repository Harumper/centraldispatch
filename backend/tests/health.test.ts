/**
 * Health endpoint test — the only route that works without a database.
 * Tests that the Express app boots and responds correctly.
 */
import { describe, it, expect, beforeAll, jest } from '@jest/globals';
import request from 'supertest';

// Env must be set before `src/index.js` is imported (it reads env at load time).
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.ENCRYPTION_KEY = 'test-encryption-key-32-characters';
process.env.SESSION_SECRET = 'test-session-secret';
process.env.NODE_ENV = 'test';
process.env.KEYCLOAK_ENABLED = 'false';

// Importing src/index.js runs app.listen(), whose callback kicks off the DNS
// forwarders sync, the schedulers and the middleware seeding — all of which hit
// the database asynchronously. Against the fake test DB they reject *after* the
// tests finish ("Cannot log after tests are done" + Prisma errors), failing the
// suite. This test only needs the Express app to answer /api/health, so stub
// those startup side-effects to no-ops. (Test-infra only — no production code
// is changed.)
jest.unstable_mockModule('../src/services/schedulerService.js', () => ({
  initScheduler: async () => {},
  getSchedulerStatus: async () => ({}),
  default: {},
}));
jest.unstable_mockModule('../src/services/archiveCleanup.js', () => ({
  startArchiveCleanup: () => {},
}));
jest.unstable_mockModule('../src/services/healthCheckScheduler.js', () => ({
  startHealthCheckScheduler: () => {},
}));
jest.unstable_mockModule('../src/services/middlewareService.js', () => ({
  default: { seedPresets: async () => {} },
}));
jest.unstable_mockModule('../src/services/dns/forwardersSync.js', () => ({
  initForwardersSync: async () => {},
}));

describe('GET /api/health', () => {
  let app: unknown;

  beforeAll(async () => {
    const mod = await import('../src/index.js');
    app = mod.default;
  });

  it('returns 200 with status ok', async () => {
    const res = await request(app as never).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('version');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('returns auth mode in response', async () => {
    const res = await request(app as never).get('/api/health');
    expect(res.body).toHaveProperty('auth');
    expect(['dev-mode', 'keycloak']).toContain(res.body.auth);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app as never).get('/api/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error', 'Route not found');
  });
});
