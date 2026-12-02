// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 3 — Traefik flow metrics read directly from /metrics:
 *  parser (HELP/TYPE skipped, labels incl. escapes, +Inf), per-service summary (totals, classes,
 *  avg, p95 from the histogram, @file accepted), router list summed, entrypoint with v3 open
 *  connections, unknown name → found:false; readTraefikMetrics never throws; route validation.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { PassThrough } from 'node:stream';

const SAMPLE = `# HELP traefik_service_requests_total How many HTTP requests processed on a service, partitioned by status code, protocol, and method.
# TYPE traefik_service_requests_total counter
traefik_service_requests_total{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file"} 900
traefik_service_requests_total{code="304",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file"} 50
traefik_service_requests_total{code="404",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file"} 40
traefik_service_requests_total{code="502",method="POST",protocol="http",service="service-dispatcher-traefik-lab@file"} 10
traefik_service_requests_total{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-edge@file"} 7
# TYPE traefik_service_request_duration_seconds histogram
traefik_service_request_duration_seconds_bucket{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file",le="0.1"} 500
traefik_service_request_duration_seconds_bucket{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file",le="0.3"} 900
traefik_service_request_duration_seconds_bucket{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file",le="1.2"} 990
traefik_service_request_duration_seconds_bucket{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file",le="+Inf"} 1000
traefik_service_request_duration_seconds_sum{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file"} 150
traefik_service_request_duration_seconds_count{code="200",method="GET",protocol="http",service="service-dispatcher-traefik-lab@file"} 1000
traefik_router_requests_total{code="200",method="GET",protocol="http",router="router-lab-example-test-root@file",service="service-dispatcher-traefik-lab@file"} 12
traefik_router_requests_total{code="200",method="GET",protocol="http",router="router-lab-example-test-wildcard@file",service="service-dispatcher-traefik-lab@file"} 30
traefik_router_requests_total{code="200",method="GET",protocol="http",router="router-lab-example-test-host-grafana@file",service="service-dispatcher-traefik-lab@file"} 5
traefik_router_requests_total{code="200",method="GET",protocol="http",router="router-lab-example-testing-root@file",service="service-dispatcher-traefik-lab@file"} 999
traefik_entrypoint_requests_total{code="200",method="GET",protocol="http",entrypoint="websecure"} 1200
traefik_open_connections{entrypoint="websecure",protocol="TCP"} 3
weird_metric{label="with \\"quotes\\" and \\\\ backslash"} 1 1700000000
`;

const found = jest.fn<(name: string) => Promise<{ Id: string; State: string } | null>>(async () => ({ Id: 'C1', State: 'running' }));
let execExit = 0;
/** Fake Dockerode client: exec → stream whose demux writes SAMPLE to stdout, then ends. */
const fakeDocker = {
  getContainer: (id: string) => ({
    exec: async (opts: { Cmd: string[] }) => ({
      start: async () => { const s = new PassThrough(); setImmediate(() => s.end()); (s as unknown as { cmd: string[]; id: string }).cmd = opts.Cmd; return s; },
      inspect: async () => ({ ExitCode: execExit }),
    }),
    id,
  }),
  modem: { demuxStream: (stream: PassThrough, out: { write: (b: Buffer) => void }, err: { write: (b: Buffer) => void }) => {
    stream.resume(); // like Dockerode: attaching the demuxer consumes the stream, so 'end' fires
    if (execExit === 0) out.write(Buffer.from(SAMPLE)); else err.write(Buffer.from('wget: can\'t connect'));
  } },
};
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker: fakeDocker, findContainerByName: found, TRAEFIK_IMAGE: 'traefik:test' }));
let instance: Record<string, unknown> | null = { id: 'i1', name: 'master', containerName: 'traefik-master', metricsPort: 23100 };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findUnique: async () => instance } } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
const execMock = jest.fn(async () => SAMPLE);

const { parsePrometheusText, summarizeFlow, estimateQuantileMs, readTraefikMetrics } = await import('../src/services/traefik/traefikMetrics.js');

describe('parsePrometheusText', () => {
  it('skips HELP/TYPE, parses labels (escapes), values, +Inf and trailing timestamps', () => {
    const s = parsePrometheusText(SAMPLE);
    expect(s.filter(x => x.name.startsWith('#'))).toHaveLength(0);
    expect(s.find(x => x.name === 'traefik_service_requests_total' && x.labels.code === '502')?.value).toBe(10);
    expect(s.find(x => x.name === 'traefik_service_request_duration_seconds_bucket' && x.labels.le === '+Inf')?.value).toBe(1000);
    expect(s.find(x => x.name === 'weird_metric')?.labels.label).toBe('with "quotes" and \\ backslash');
    expect(s.find(x => x.name === 'traefik_open_connections')?.labels.entrypoint).toBe('websecure');
  });
});

describe('summarizeFlow', () => {
  it('service (with or without @file): totals, classes, codes, avg and p95 from the histogram; sibling service excluded', () => {
    const f = summarizeFlow(parsePrometheusText(SAMPLE), { service: 'service-dispatcher-traefik-lab' });
    expect(f).toMatchObject({ scope: 'service', found: true, requestsTotal: 1000, byClass: { '2xx': 900, '3xx': 50, '4xx': 40, '5xx': 10, other: 0 }, durationCount: 1000, avgMs: 150 });
    expect(f.byCode).toEqual({ '200': 900, '304': 50, '404': 40, '502': 10 });
    // p95: target 950 falls in the (0.3, 1.2] bucket (900 → 990): 0.3 + 0.9 × 50/90 = 0.8 s
    expect(f.p95Ms).toBe(800);
    expect(summarizeFlow(parsePrometheusText(SAMPLE), { service: 'service-dispatcher-traefik-lab@file' }).requestsTotal).toBe(1000);
  });
  it('router list is summed; entrypoint carries the v3 open connections; unknown name → found:false, zeros', () => {
    const r = summarizeFlow(parsePrometheusText(SAMPLE), { routers: ['router-lab-example-test-root', 'router-lab-example-test-wildcard'] });
    expect(r).toMatchObject({ scope: 'router', found: true, requestsTotal: 42, avgMs: null, p95Ms: null });
    // trailing * = prefix (per-host routers); the sibling domain `lab.example.testing` must not leak in
    expect(summarizeFlow(parsePrometheusText(SAMPLE), { routers: ['router-lab-example-test-root', 'router-lab-example-test-host-*'] }).requestsTotal).toBe(17);
    const e = summarizeFlow(parsePrometheusText(SAMPLE), { entrypoint: 'websecure' });
    expect(e).toMatchObject({ scope: 'entrypoint', found: true, requestsTotal: 1200, openConnections: 3 });
    expect(summarizeFlow(parsePrometheusText(SAMPLE), { service: 'service-ghost' })).toMatchObject({ found: false, requestsTotal: 0, avgMs: null });
  });
  it('estimateQuantileMs: interpolates; quantile landing in +Inf returns the last finite bound; empty → null', () => {
    const b = new Map<number, number>([[0.1, 50], [0.5, 90], [Infinity, 100]]);
    expect(estimateQuantileMs(b, 100, 0.5)).toBe(100);   // exactly the first bucket bound
    expect(estimateQuantileMs(b, 100, 0.9)).toBe(500);
    expect(estimateQuantileMs(b, 100, 0.99)).toBe(500);  // beyond the finite buckets → last bound
    expect(estimateQuantileMs(new Map(), 0, 0.95)).toBeNull();
  });
});

describe('readTraefikMetrics', () => {
  it('running → text via exec wget on 127.0.0.1:8082; stopped / missing / exec failure → null + reason', async () => {
    const r = await readTraefikMetrics('traefik-master', { client: {} as never, exec: execMock as never });
    expect(r.text).toBe(SAMPLE);
    expect(execMock).toHaveBeenCalledWith({}, 'C1', ['wget', '-qO-', 'http://127.0.0.1:8082/metrics']);
    found.mockResolvedValueOnce({ Id: 'C1', State: 'exited' });
    expect(await readTraefikMetrics('x', { client: {} as never, exec: execMock as never })).toMatchObject({ text: null, reason: 'Container is exited' });
    found.mockResolvedValueOnce(null);
    expect((await readTraefikMetrics('x', { client: {} as never, exec: execMock as never })).text).toBeNull();
    const failing = jest.fn(async () => { throw new Error('exec wget exited 1'); });
    expect(await readTraefikMetrics('x', { client: {} as never, exec: failing as never })).toMatchObject({ text: null, reason: expect.stringContaining('exec wget exited 1') });
  });
});

describe('execCapture (fake Dockerode)', () => {
  it('returns demuxed stdout on exit 0 and throws with stderr otherwise', async () => {
    const { execCapture } = await import('../src/services/traefik/traefikMetrics.js');
    expect(await execCapture(fakeDocker as never, 'C1', ['wget'])).toBe(SAMPLE);
    execExit = 1;
    await expect(execCapture(fakeDocker as never, 'C1', ['wget'])).rejects.toThrow(/exited 1: wget: can't connect/);
    execExit = 0;
  });
});

describe('GET /traefik/instances/:id/metrics', () => {
  it('requires a filter (400); happy path through the real exec reader; no metrics port → available:false; unknown instance 404', async () => {
    const routerMod = (await import('../src/routes/traefik/metrics.js')).default;
    const app = express(); app.use('/traefik', routerMod);
    await request(app).get('/traefik/instances/i1/metrics').expect(400);
    const ok = await request(app).get('/traefik/instances/i1/metrics?service=service-dispatcher-traefik-lab').expect(200);
    expect(ok.body).toMatchObject({ available: true, instance: { id: 'i1', name: 'master' }, flow: { requestsTotal: 1000, p95Ms: 800 } });
    expect(typeof ok.body.sampledAt).toBe('string');
    const routers = await request(app).get('/traefik/instances/i1/metrics?router=router-lab-example-test-root,%20router-lab-example-test-wildcard').expect(200);
    expect(routers.body.flow).toMatchObject({ scope: 'router', requestsTotal: 42 });
    execExit = 1;
    const down = await request(app).get('/traefik/instances/i1/metrics?entrypoint=websecure').expect(200);
    expect(down.body).toMatchObject({ available: false, reason: expect.stringContaining('Metrics unreachable') });
    execExit = 0;
    instance = { ...instance!, metricsPort: null };
    const off = await request(app).get('/traefik/instances/i1/metrics?entrypoint=websecure').expect(200);
    expect(off.body).toMatchObject({ available: false, reason: expect.stringContaining('not enabled') });
    instance = null;
    await request(app).get('/traefik/instances/i1/metrics?entrypoint=websecure').expect(404);
  });
});
