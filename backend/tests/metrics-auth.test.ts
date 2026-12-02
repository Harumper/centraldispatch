// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * /metrics and /prometheus-sd were anonymous and mounted before the rate
 * limiter. They are now gated by metricsAuth, fail-closed:
 *  - METRICS_TOKEN set → bearer required (401 otherwise, timing-safe compare);
 *  - METRICS_PUBLIC=true → anonymous allowed (explicit opt-in);
 *  - neither → 403, and no metric collection happens.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const collect = jest.fn(async () => {});
jest.unstable_mockModule('../src/services/metrics/businessCollector.js', () => ({ collectBusinessMetrics: collect }));
jest.unstable_mockModule('../src/services/metrics/registry.js', () => ({ register: { contentType: 'text/plain', metrics: async () => 'up 1\n' } }));
const buildSdTargets = jest.fn(async () => [{ targets: ['10.0.0.1:8082'], labels: { role: 'MASTER' } }]);
jest.unstable_mockModule('../src/services/prometheusSdService.js', () => ({ buildSdTargets }));

const { metricsAuth, metricsAccessMode } = await import('../src/middleware/metricsAuth.js');
const metricsRoute = (await import('../src/routes/metrics.js')).default;
const sdRoute = (await import('../src/routes/prometheusSd.js')).default;

const app = express();
app.use('/metrics', metricsAuth, metricsRoute);
app.use('/prometheus-sd', metricsAuth, sdRoute);

const TOKEN = 'scrape-token-0123456789abcdef';
const saved = { token: process.env.METRICS_TOKEN, pub: process.env.METRICS_PUBLIC };
beforeEach(() => { collect.mockClear(); buildSdTargets.mockClear(); delete process.env.METRICS_TOKEN; delete process.env.METRICS_PUBLIC; });
afterEach(() => { if (saved.token) process.env.METRICS_TOKEN = saved.token; if (saved.pub) process.env.METRICS_PUBLIC = saved.pub; });

describe('closed (nothing configured)', () => {
  it('403 on both endpoints, nothing collected', async () => {
    expect(metricsAccessMode({})).toBe('closed');
    const m = await request(app).get('/metrics').expect(403);
    expect(m.body.error).toMatch(/METRICS_TOKEN/);
    await request(app).get('/prometheus-sd').expect(403);
    expect(collect).not.toHaveBeenCalled();
    expect(buildSdTargets).not.toHaveBeenCalled();
  });
});

describe('token mode', () => {
  beforeEach(() => { process.env.METRICS_TOKEN = TOKEN; });
  it('401 without a bearer, with a wrong one, or with a same-length wrong one', async () => {
    await request(app).get('/metrics').expect(401);
    await request(app).get('/metrics').set('Authorization', `Bearer ${TOKEN}x`).expect(401);
    await request(app).get('/metrics').set('Authorization', `Bearer ${'x'.repeat(TOKEN.length)}`).expect(401);
    await request(app).get('/prometheus-sd').set('Authorization', 'Basic abc').expect(401);
    expect(collect).not.toHaveBeenCalled();
  });
  it('200 with the right bearer on both endpoints', async () => {
    const m = await request(app).get('/metrics').set('Authorization', `Bearer ${TOKEN}`).expect(200);
    expect(m.text).toContain('up 1');
    const sd = await request(app).get('/prometheus-sd').set('Authorization', `Bearer ${TOKEN}`).expect(200);
    expect(sd.body[0].targets).toEqual(['10.0.0.1:8082']);
    expect(collect).toHaveBeenCalledTimes(1);
  });
  it('token wins over METRICS_PUBLIC', async () => {
    process.env.METRICS_PUBLIC = 'true';
    expect(metricsAccessMode(process.env)).toBe('token');
    await request(app).get('/metrics').expect(401);
  });
});

describe('public opt-in', () => {
  it('METRICS_PUBLIC=true → anonymous 200', async () => {
    process.env.METRICS_PUBLIC = 'true';
    await request(app).get('/metrics').expect(200);
    await request(app).get('/prometheus-sd').expect(200);
  });
  it('any other value than "true" stays closed', async () => {
    process.env.METRICS_PUBLIC = '1';
    await request(app).get('/metrics').expect(403);
  });
});
