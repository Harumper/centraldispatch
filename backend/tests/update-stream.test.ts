// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Progress SSE (recreate/update): the server sends an explicit `end` event before closing (a
 * plain close is an `error` for EventSource — the cause of the false "Connection lost"), replays
 * the job's events on (re)connect, heartbeats while the job runs, and ends the DB fallback the
 * same way. The health wait emits periodic progress ticks.
 */
import { describe, it, expect, jest } from '@jest/globals';
import http from 'node:http';
import express from 'express';

const logs: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { containerUpdateLog: { findFirst: async () => logs[0] ?? null } } }));
const { updateProgressEmitter } = await import('../src/services/containerUpdate/updateProgressEmitter.js');
jest.unstable_mockModule('../src/services/containerUpdateService.js', () => ({ updateProgressEmitter }));
const { createUpdateStreamRouter } = await import('../src/routes/containerUpdates/updateStream.js');

function read(server: http.Server, path: string, ms: number, between?: () => void): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const { port } = server.address() as { port: number };
    const req = http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => { body += c.toString('utf8'); });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      setTimeout(() => between?.(), 15);
      setTimeout(() => { req.destroy(); resolve({ status: res.statusCode ?? 0, body }); }, ms);
    });
    req.on('error', (e) => { if ((e as NodeJS.ErrnoException).code !== 'ECONNRESET') reject(e); });
  });
}
const app = express(); app.use('/cu', createUpdateStreamRouter({ heartbeatMs: 25 }));

describe('GET /container-updates/update/:id/stream', () => {
  it('live job: replays past events, heartbeats, then on complete sends the event AND `event: end` before closing', async () => {
    const job = updateProgressEmitter.createJob('i1', 'master')!;
    updateProgressEmitter.emitProgress(job.jobId, 'stopping', 'done', 'Container stopped');
    const server = app.listen(0);
    try {
      const out = await read(server, `/cu/update/i1/stream?jobId=${job.jobId}`, 200, () => {
        setTimeout(() => updateProgressEmitter.emitProgress(job.jobId, 'complete', 'done', 'Instance master recreated'), 60);
      });
      expect(out.status).toBe(200);
      expect(out.body).toMatch(/"step":"stopping"/);                 // replay
      expect(out.body.match(/: ping\n\n/g)?.length ?? 0).toBeGreaterThanOrEqual(1); // heartbeat while running
      const complete = out.body.indexOf('"step":"complete"'); const end = out.body.indexOf('event: end\ndata: {}\n\n');
      expect(complete).toBeGreaterThan(-1); expect(end).toBeGreaterThan(complete); // end AFTER complete
      expect(updateProgressEmitter.listenerCount('progress')).toBe(0);
    } finally { server.close(); }
  });
  it('finished job: full replay then `end`; unknown job with a DB log: synthetic event then `end`; nothing → 404', async () => {
    const job = updateProgressEmitter.createJob('i2', 'disp')!;
    updateProgressEmitter.emitProgress(job.jobId, 'complete', 'done', 'done');
    const server = app.listen(0);
    try {
      const done = await read(server, `/cu/update/i2/stream?jobId=${job.jobId}`, 150);
      expect(done.body).toMatch(/"step":"complete"[\s\S]*event: end/);
      logs.push({ instanceId: 'i9', success: true, checkedAt: new Date(), error: null });
      const fallback = await read(server, '/cu/update/i9/stream?jobId=ghost', 150);
      expect(fallback.body).toMatch(/Update completed \(from logs\)[\s\S]*event: end/);
      logs.length = 0;
      const none = await read(server, '/cu/update/i9/stream?jobId=ghost', 150);
      expect(none.status).toBe(404);
    } finally { server.close(); }
  });
});

describe('waitForHealthy progress ticks', () => {
  it('calls onTick with the elapsed seconds on every poll (periodic message during the health wait)', async () => {
    const fakeDocker = { getContainer: () => ({ inspect: async () => ({ Id: 'c', State: { Status: 'running', Running: true }, RestartCount: 0 }) }) };
    jest.unstable_mockModule('dockerode', () => ({ default: jest.fn(() => fakeDocker) }));
    jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ findContainerByName: async () => ({ Id: 'c', State: 'running' }), TRAEFIK_IMAGE: 'traefik:test' }));
    const { waitForHealthy } = await import('../src/services/containerUpdate/updateOperations.js');
    const ticks: number[] = [];
    const ok = await waitForHealthy('x', { expectPing: false, pollMs: 5, timeoutMs: 2000, onTick: (s) => ticks.push(s) });
    expect(ok).toBe(true);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
  });
});
