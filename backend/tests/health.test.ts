/**
 * Health endpoint test — the only route that works without a database.
 * Tests that the Express app boots and responds correctly.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import request from 'supertest';

// Set required env vars before importing the app
beforeAll(() => {
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
  process.env.ENCRYPTION_KEY = 'test-encryption-key-32-characters';
  process.env.SESSION_SECRET = 'test-session-secret';
  process.env.NODE_ENV = 'test';
  process.env.KEYCLOAK_ENABLED = 'false';
});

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
