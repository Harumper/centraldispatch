// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * S2 — unexpected 500s answer a GENERIC message outside dev: err.message (paths, hosts,
 * library internals) stays in the server logs. Errors thrown with an explicit 4xx status
 * keep their user-facing message; dev keeps message + stack for debugging.
 */
import { describe, it, expect, jest, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../src/middleware/errorHandler.js';

function appWith(env: string | undefined) {
  process.env.NODE_ENV = env;
  const app = express();
  app.get('/boom', () => { throw new Error('ECONNREFUSED 10.0.0.5:5432 at /app/src/db.ts'); });
  app.get('/teapot', () => { const e = new Error('explicit user-facing refusal') as Error & { status?: number }; e.status = 418; throw e; });
  app.use(errorHandler);
  return app;
}
const ORIG = process.env.NODE_ENV;
afterEach(() => { process.env.NODE_ENV = ORIG; });

describe('errorHandler', () => {
  it('production: generic 500, no message, no stack — the detail is only logged', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await request(appWith('production')).get('/boom').expect(500);
    expect(r.body).toEqual({ error: 'Internal server error' });
    expect(JSON.stringify(r.body)).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|\/app\/src/);
    expect(logged).toHaveBeenCalled(); // the real error went to the server logs
    logged.mockRestore();
  });
  it('an explicit 4xx thrown keeps its user-facing message in production', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await request(appWith('production')).get('/teapot').expect(418);
    expect(r.body.error).toBe('explicit user-facing refusal');
    logged.mockRestore();
  });
  it('development keeps the detail and the stack', async () => {
    const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
    const r = await request(appWith('development')).get('/boom').expect(500);
    expect(r.body.error).toMatch(/ECONNREFUSED/);
    expect(r.body.stack).toBeDefined();
    logged.mockRestore();
  });
});
