// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Health endpoint test — the only route that works without a database.
 * Tests that the Express app boots and responds correctly.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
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
// The background start-up tasks too: against the dev container they would reach the real Docker socket
// (cert-manager provisioning), and they used to outlive this file — their late import() failed the NEXT
// test file in an in-band run (CI). Every export their other importers use is stubbed.
jest.unstable_mockModule('../src/services/certManager/masterJobs.js', () => ({
  failInterruptedApiJobs: async () => 0, importSummary: async () => ({}), requestApiJob: async () => ({}),
}));
jest.unstable_mockModule('../src/services/certManager/certManagerBootstrap.js', () => ({
  bootstrapCertManager: async () => ({}), writeTlsSourceMarker: async () => {},
}));
jest.unstable_mockModule('../src/services/traefik/errorPagesBootstrap.js', () => ({
  reconcileErrorPagesOnStart: async () => ({ masters: 0, rewritten: [] }),
}));

// Under load (the whole suite + the front's vitest on the same host) importing the WHOLE app takes 20-30 s and the FIRST
// request pays a cold start (~0.7 s idle, measured with --testTimeout=60): jest's default 5 s per test / hook made the first
// test flake. Explicit, generous budgets — the behaviour checked is unchanged (test infra only, no application code).
const IMPORT_BUDGET_MS = 120_000;
const REQUEST_BUDGET_MS = 30_000;

describe('GET /api/health', () => {
  let app: unknown;
  let startupSettled: Promise<void> = Promise.resolve();

  beforeAll(async () => {
    const mod = await import('../src/index.js');
    app = mod.default;
    startupSettled = mod.startupSettled;
  }, IMPORT_BUDGET_MS);
  // Nothing of the start-up may run after this file (bounded: a start-up step that throws never settles it).
  afterAll(async () => { await Promise.race([startupSettled, new Promise((r) => setTimeout(r, 15_000))]); }, 20_000);

  it('returns 200 with status ok — and neither version nor auth mode (S2: public endpoint, reconnaissance data)', async () => {
    const res = await request(app as never).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).not.toHaveProperty('version');
    expect(res.body).not.toHaveProperty('auth');
  }, REQUEST_BUDGET_MS);

  it('returns 404 for unknown routes', async () => {
    const res = await request(app as never).get('/api/nonexistent');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error', 'Route not found');
  }, REQUEST_BUDGET_MS);
});
