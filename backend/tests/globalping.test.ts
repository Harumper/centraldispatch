// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * G1 — Globalping backend: HTTP by default (any status code = reachable, latency = TCP
 * connect, first byte as fallback, never the total), ICMP ping as an option; per-region
 * results (a probe can fail alone), server-side poll
 * capped at 20 s, 60 s per-target cache (repeated clicks never burn the quota), token
 * sent as Bearer when configured, graceful 'unavailable' on quota/down/timeout. The
 * endpoint answers explicit states (disabled / no_target), needs traefik:read, and the
 * settings responses NEVER carry the token (only globalpingTokenSet).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

// ---------- service (fake Globalping) ----------
const { measureGlobalLatency } = await import('../src/services/globalpingService.js');

type Handler = (url: string, init?: RequestInit) => { status: number; json: unknown };
const calls: Array<{ url: string; init?: RequestInit }> = [];
const resp = (status: number, json: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => json }) as Response;
const fakeFetch = (handler: Handler) => (async (url: string | URL, init?: RequestInit) => {
  calls.push({ url: String(url), init });
  const r = handler(String(url), init);
  return resp(r.status, r.json);
}) as typeof fetch;
const probes = [
  { probe: { continent: 'EU', country: 'FI', city: 'Helsinki' }, result: { status: 'finished', stats: { avg: 21.4, loss: 0 } } },
  { probe: { continent: 'NA', country: 'US', city: 'Dallas' }, result: { status: 'finished', stats: { avg: 95.2, loss: 0 } } },
  { probe: { continent: 'AS', country: 'JP', city: 'Tokyo' }, result: { status: 'finished', stats: { avg: null, loss: 100 } } },
];
const healthy: Handler = (url, init) => {
  if (url.endsWith('/measurements') && init?.method === 'POST') return { status: 202, json: { id: 'm1', probesCount: 3 } };
  return { status: 200, json: { status: 'finished', results: probes } };
};
const httpProbes = [
  { probe: { continent: 'EU', country: 'FI', city: 'Helsinki' }, result: { status: 'finished', statusCode: 308, timings: { total: 185, dns: 12, tcp: 41.27, tls: 60, firstByte: 70 } } },
  { probe: { continent: 'SA', country: 'BR', city: 'Sao Paulo' }, result: { status: 'finished', statusCode: 404, timings: { total: 1167, tcp: null, firstByte: 233.4 } } },
  { probe: { continent: 'OC', country: 'AU', city: 'Sydney' }, result: { status: 'finished', statusCode: null, timings: { total: null, tcp: null, firstByte: null } } },
  { probe: { continent: 'AS', country: 'JP', city: 'Tokyo' }, result: { status: 'failed', timings: {} } },
];
const httpHealthy: Handler = (url, init) => (url.endsWith('/measurements') && init?.method === 'POST')
  ? { status: 202, json: { id: 'h1', probesCount: 4 } } : { status: 200, json: { status: 'finished', results: httpProbes } };
beforeEach(() => { calls.length = 0; });

describe('globalpingService — HTTP (default mode)', () => {
  it('default = an HTTPS HEAD on / from one probe per continent (never ICMP)', async () => {
    const r = await measureGlobalLatency('http-default.example', null, undefined, { fetchFn: fakeFetch(httpHealthy) });
    const body = JSON.parse(String(calls[0].init?.body));
    expect([body.type, body.measurementOptions, body.target, body.locations.length]).toEqual(['http', { protocol: 'HTTPS', request: { method: 'HEAD', path: '/' } }, 'http-default.example', 5]);
    expect(r).toMatchObject({ status: 'ok', mode: 'HTTP' });
  });
  it('any status code = reachable; latency = TCP connect, first byte as fallback, never the total; no answer = failed', async () => {
    const r = await measureGlobalLatency('http-read.example', null, 'HTTP', { fetchFn: fakeFetch(httpHealthy) });
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.regions.map((x) => [x.continent, x.status, x.latencyMs, x.lossPct])).toEqual([
      ['EU', 'ok', 41.3, null], // 308 still answers; tcp, not the 185 ms total
      ['SA', 'ok', 233.4, null], // 404 answers too; no tcp timing → first byte
      ['OC', 'failed', null, null], // finished without a status code: no answer
      ['AS', 'failed', null, null],
    ]);
  });
  it('the cache is per target AND mode: switching to PING measures again', async () => {
    await measureGlobalLatency('switch.example', null, 'HTTP', { fetchFn: fakeFetch(httpHealthy) });
    const r = await measureGlobalLatency('switch.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    expect(calls.filter((c) => c.init?.method === 'POST').map((c) => JSON.parse(String(c.init?.body)).type)).toEqual(['http', 'ping']);
    expect(r).toMatchObject({ status: 'ok', mode: 'PING' });
  });
});

describe('globalpingService — PING mode', () => {
  it('PING = ICMP echo, 3 packets', async () => {
    await measureGlobalLatency('ping-body.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ type: 'ping', measurementOptions: { packets: 3 } });
  });
  it('one probe per continent, per-region results, the failed probe shown as failed (no average)', async () => {
    const r = await measureGlobalLatency('cd.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(JSON.parse(String(calls[0].init?.body)).locations).toHaveLength(5);
    expect(r.regions.map((x) => [x.continent, x.status, x.latencyMs])).toEqual([
      ['EU', 'ok', 21.4], ['NA', 'ok', 95.2], ['AS', 'failed', null],
    ]);
  });
  it('60 s cache: a second immediate call makes NO Globalping request', async () => {
    await measureGlobalLatency('cd.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    const before = calls.length;
    const r2 = await measureGlobalLatency('cd.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    expect(r2.status).toBe('ok');
    expect(calls.length).toBe(before);
  });
  it('token → sent as Bearer (trimmed) on the create call; absent otherwise', async () => {
    await measureGlobalLatency('tokened.example', '  gp_secret\n', 'PING', { fetchFn: fakeFetch(healthy) });
    const h = calls[0].init?.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer gp_secret');
    const anon = JSON.stringify(calls.filter(c => String(c.url).endsWith('/measurements') && !c.init?.method));
    expect(anon).not.toContain('gp_secret');
  });
  it('401 fix: no token, empty or whitespace token → NO Authorization header at all (anonymous, like the working wget)', async () => {
    for (const bad of [null, '', '   '] as const) {
      calls.length = 0;
      await measureGlobalLatency(`anon-${String(bad).length}.example`, bad as string | null, 'PING', { fetchFn: fakeFetch(healthy) });
      const h = calls[0].init?.headers as Record<string, string>;
      expect(Object.keys(h)).not.toContain('Authorization');
    }
  });
  it('quota (429) → unavailable naming the quota; network down → unavailable; both cached', async () => {
    const q = await measureGlobalLatency('quota.example', null, 'PING', { fetchFn: fakeFetch(() => ({ status: 429, json: {} })) });
    expect(q).toMatchObject({ status: 'unavailable', reason: expect.stringMatching(/quota/) });
    const down = (async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }) as unknown as typeof fetch;
    const d = await measureGlobalLatency('down.example', null, 'PING', { fetchFn: down });
    expect(d).toMatchObject({ status: 'unavailable', reason: expect.stringMatching(/unreachable.*ECONNREFUSED/) });
    const before = calls.length;
    await measureGlobalLatency('quota.example', null, 'PING', { fetchFn: fakeFetch(healthy) });
    expect(calls.length).toBe(before); // the failure is cached too
  });
  it('poll never ends → unavailable at the 20 s cap (injected clock, no real waiting)', async () => {
    let t = 0;
    const pending: Handler = (url, init) => (url.endsWith('/measurements') && init?.method === 'POST')
      ? { status: 202, json: { id: 'm2' } } : { status: 200, json: { status: 'in-progress', results: [] } };
    const r = await measureGlobalLatency('slow.example', null, 'PING', { fetchFn: fakeFetch(pending), now: () => { t += 15_000; return t; } });
    expect(r).toMatchObject({ status: 'unavailable', reason: expect.stringMatching(/timed out/) });
  });
});

// ---------- endpoint ----------
const state = { settings: {} as Record<string, unknown> };
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => state.settings, refreshSettings: async () => state.settings }));
jest.unstable_mockModule('../src/services/globalpingService.js', () => ({ measureGlobalLatency: async (target: string, token: string | null, mode: string) => ({ status: 'ok', target, token, mode, regions: [] }) }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ decrypt: (v: string) => { if (v === 'enc:CORRUPT') throw new Error('bad ciphertext'); return v.replace('enc:', ''); }, encrypt: (v: string) => 'enc:' + v }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({
  requirePermission: (perm: string) => (req: express.Request, res: express.Response, next: express.NextFunction) =>
    (perm === 'traefik:read' && req.headers['x-user'] === '1') ? next() : res.status(403).json({ error: 'forbidden' }),
}));
const globalLatencyRoutes = (await import('../src/routes/system/globalLatency.js')).default;
const app = express(); app.use('/system', globalLatencyRoutes);

describe('POST /system/global-latency', () => {
  it('403 without traefik:read; disabled → {status:disabled}; no target → {status:no_target}', async () => {
    await request(app).post('/system/global-latency').expect(403);
    state.settings = { globalpingEnabled: false };
    expect((await request(app).post('/system/global-latency').set('x-user', '1').expect(200)).body).toEqual({ status: 'disabled' });
    state.settings = { globalpingEnabled: true, globalpingTarget: '  ' };
    expect((await request(app).post('/system/global-latency').set('x-user', '1').expect(200)).body).toEqual({ status: 'no_target' });
  });
  it('enabled + target → measures, with the token DECRYPTED server-side', async () => {
    state.settings = { globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingToken: 'enc:gp_secret' };
    const r = await request(app).post('/system/global-latency').set('x-user', '1').expect(200);
    expect(r.body).toMatchObject({ status: 'ok', target: 'cd.example', token: 'gp_secret', mode: 'HTTP' }); // no mode stored → HTTP
    state.settings = { globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingMode: 'PING' };
    expect((await request(app).post('/system/global-latency').set('x-user', '1').expect(200)).body).toMatchObject({ mode: 'PING' });
  });
  it('401 fix: an undecryptable stored token degrades to an ANONYMOUS measurement (token null), never a broken header', async () => {
    state.settings = { globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingToken: 'enc:CORRUPT' };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await request(app).post('/system/global-latency').set('x-user', '1').expect(200);
    expect(r.body).toMatchObject({ status: 'ok', target: 'cd.example', token: null });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
