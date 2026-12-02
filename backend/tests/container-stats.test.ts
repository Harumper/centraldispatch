// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 2 — live Docker stats per container:
 *  normalisation follows the docker CLI (CPU delta × cpus, memory minus cache, nets summed, blkio read/write);
 *  running container → stats + identity; stopped → available:false with identity; missing → found:false;
 *  the route serves the Traefik or the WAF container and never 500s on an unavailable one.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

let state: { running: boolean; found: boolean } = { running: true, found: true };
const statsFn = jest.fn(async () => RAW);
const inspectFn = jest.fn(async () => ({
  Config: { Image: 'traefik:v3.7.5' },
  State: { Status: state.running ? 'running' : 'exited', Running: state.running, StartedAt: '2026-09-30T10:00:00Z' },
  NetworkSettings: { Ports: { '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '80' }], '443/tcp': [{ HostIp: '', HostPort: '443' }], '8080/tcp': null } },
}));
const fakeClient = { getContainer: (_id: string) => ({ inspect: inspectFn, stats: statsFn }) };
const findContainerByName = jest.fn(async (name: string) => (state.found ? { Id: `id-${name}`, State: state.running ? 'running' : 'exited' } : null));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker: fakeClient, findContainerByName, TRAEFIK_IMAGE: 'traefik:v3.7.5' }));
let instance: Record<string, unknown> | null = { id: 'i1', name: 'master', role: 'MASTER', containerName: 'traefik-master', wafEnabled: true, wafContainerName: 'waf-master' };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: { traefikInstance: { findUnique: async () => instance } } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const { normalizeDockerStats, collectContainerStats } = await import('../src/services/traefik/containerStats.js');
const statsRouter = (await import('../src/routes/traefik/stats.js')).default;
const app = express(); app.use('/traefik', statsRouter);

const RAW = {
  read: '2026-10-01T08:00:00.000000000Z',
  cpu_stats: { cpu_usage: { total_usage: 2_000_000_000 }, system_cpu_usage: 100_000_000_000, online_cpus: 4 },
  precpu_stats: { cpu_usage: { total_usage: 1_000_000_000 }, system_cpu_usage: 90_000_000_000 },
  memory_stats: { usage: 150 * 1024 * 1024, limit: 512 * 1024 * 1024, stats: { inactive_file: 50 * 1024 * 1024 } },
  networks: { eth0: { rx_bytes: 1000, tx_bytes: 500 }, eth1: { rx_bytes: 24, tx_bytes: 1 } },
  blkio_stats: { io_service_bytes_recursive: [{ op: 'Read', value: 4096 }, { op: 'Write', value: 8192 }, { op: 'Sync', value: 1 }] },
  pids_stats: { current: 12 },
};
const NOW = () => new Date('2026-10-01T08:00:30Z');

beforeEach(() => { state = { running: true, found: true }; instance = { id: 'i1', name: 'master', role: 'MASTER', containerName: 'traefik-master', wafEnabled: true, wafContainerName: 'waf-master' }; findContainerByName.mockClear(); statsFn.mockClear(); });

describe('normalizeDockerStats', () => {
  it('matches the docker CLI: CPU = Δcpu/Δsys × cpus × 100; memory minus page cache; networks summed; blkio read/write only', () => {
    const s = normalizeDockerStats(RAW, NOW);
    expect(s.cpuPercent).toBe(40); // 1e9 / 1e10 × 4 × 100
    expect(s.memoryUsedBytes).toBe(100 * 1024 * 1024);
    expect(s.memoryLimitBytes).toBe(512 * 1024 * 1024);
    expect(s.memoryPercent).toBe(19.5);
    expect(s.netRxBytes).toBe(1024); expect(s.netTxBytes).toBe(501);
    expect(s.blockReadBytes).toBe(4096); expect(s.blockWriteBytes).toBe(8192);
    expect(s.pids).toBe(12);
    expect(s.sampledAt).toBe(RAW.read);
  });
  it('no deltas → 0 % CPU; unlimited memory → null limit/percent; empty payload tolerated', () => {
    const s = normalizeDockerStats({ memory_stats: { usage: 10, limit: 2 ** 63 } }, NOW);
    expect(s.cpuPercent).toBe(0); expect(s.memoryLimitBytes).toBeNull(); expect(s.memoryPercent).toBeNull();
    expect(s.netRxBytes).toBe(0); expect(s.sampledAt).toBe(NOW().toISOString());
  });
});

describe('collectContainerStats', () => {
  it('running → identity (image, uptime, sorted ports) + stats', async () => {
    const r = await collectContainerStats('traefik-master', { client: fakeClient as never, now: () => new Date('2026-09-30T11:00:00Z') });
    expect(r.found && r.available).toBe(true);
    expect(r.container).toMatchObject({ name: 'traefik-master', image: 'traefik:v3.7.5', state: 'running', uptimeSec: 3600, ports: ['443/tcp → 0.0.0.0:443', '80/tcp → 0.0.0.0:80'] });
    expect(r.stats?.cpuPercent).toBe(40);
  });
  it('stopped → available:false with the reason and the identity, stats never requested', async () => {
    state.running = false;
    const r = await collectContainerStats('traefik-master', { client: fakeClient as never });
    expect(r).toMatchObject({ found: true, available: false });
    expect(r.reason).toMatch(/exited/); expect(r.container?.uptimeSec).toBeNull(); expect(statsFn).not.toHaveBeenCalled();
  });
  it('missing → found:false', async () => {
    state.found = false;
    expect(await collectContainerStats('ghost', { client: fakeClient as never })).toMatchObject({ found: false, available: false });
  });
});

describe('GET /traefik/instances/:id/stats', () => {
  it('traefik target by default; waf target picks the WAF container; unknown instance → 404; no WAF → available:false (200)', async () => {
    const r = await request(app).get('/traefik/instances/i1/stats').expect(200);
    expect(r.body).toMatchObject({ target: 'traefik', instance: { id: 'i1', name: 'master', role: 'MASTER' }, available: true });
    expect(findContainerByName).toHaveBeenLastCalledWith('traefik-master', expect.anything());
    await request(app).get('/traefik/instances/i1/stats?target=waf').expect(200);
    expect(findContainerByName).toHaveBeenLastCalledWith('waf-master', expect.anything());
    instance = { ...instance!, wafContainerName: null };
    const noWaf = await request(app).get('/traefik/instances/i1/stats?target=waf').expect(200);
    expect(noWaf.body).toMatchObject({ target: 'waf', found: false, available: false });
    instance = null;
    await request(app).get('/traefik/instances/nope/stats').expect(404);
  });
});
