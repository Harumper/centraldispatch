// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup P1 — robust ports at deploy time.
 *  (e) a Created/Exited container whose bindings no longer match the DB is recreated (its old
 *      bindings would be replayed by start()); same bindings → plain start();
 *  (d) Docker "port is already allocated" / "address already in use" → 409 PORT_IN_USE naming
 *      the port, instead of the generic 500; any other failure stays a 500.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import os from 'os';
import path from 'path';
import fs from 'fs';

type Row = Record<string, unknown>;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ports-deploy-'));
fs.mkdirSync(path.join(base, 'traefik-edge'));

let instance: Row = {};
let existing: { Id: string; State: string } | null = null;
let actualBindings: Row = {};
let deployError: Error | null = null;
const calls: string[] = [];
const container = {
  inspect: async () => ({ HostConfig: { PortBindings: actualBindings } }),
  start: async () => { calls.push('start'); },
  remove: async () => { calls.push('remove'); },
};
const db = {
  traefikInstance: { findUnique: async () => instance, update: async () => instance },
  appSettings: { findUnique: async () => ({ acmeEmail: 'ops@corp.test' }) },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: { getContainer: () => container }, CONFIG_BASE_PATH: base, findContainerByName: async () => existing,
}));
jest.unstable_mockModule('../src/services/traefik/networkPreflight.js', () => ({ preflightInstanceTopology: async () => ({ plan: { applied: ['cd-ctrl-edge'], blockers: [] } }) }));
jest.unstable_mockModule('../src/services/traefik/networkLifecycle.js', () => ({ provisionInstanceNetworks: async () => {} }));
jest.unstable_mockModule('../src/services/traefik/errorPagesContainer.js', () => ({ ensureErrorPages: async () => {}, attachErrorPagesToDispatcher: async () => {} }));
jest.unstable_mockModule('../src/services/certSocle/master/acmeChannel.js', () => ({ ensureAcmeChannelIfFiles: async () => false, ensureAcmeChannel: async () => false, ensureApiChannel: async () => false }));
jest.unstable_mockModule('../src/services/traefik/composeGenerator.js', () => ({
  generateDockerCompose: async () => ({}), createContainer: async () => { calls.push('create'); },
}));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { DEPLOY: 'DEPLOY' }, AuditCategory: { TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { deployInstance: async () => { if (deployError) throw deployError; return { success: true, message: 'Instance deployed' }; } } }));
jest.unstable_mockModule('../src/services/validationService.js', () => ({ default: { validateBeforeDeployment: async () => ({ valid: true, warnings: [] }) } }));
jest.unstable_mockModule('../src/services/containerUpdateService.js', () => ({ startUpdateJob: async () => ({}) }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const { deployInstance } = await import('../src/services/traefik/containerManager.js');
const { bindingsMatch, parsePortInUse } = await import('../src/services/traefik/portBindings.js');
const deployment = (await import('../src/routes/traefik/deployment.js')).default;
const app = express(); app.use(express.json()); app.use('/t', deployment);

const master = (http: number, https: number): Row => ({
  id: 'm1', name: 'edge', containerName: 'traefik-edge', role: 'MASTER', parentId: null, httpPort: http, httpsPort: https,
  dashboardPort: null, metricsPort: 23100, config: null, domains: [], children: [],
  entryPoints: [{ name: 'web', port: http, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: https, transport: 'TCP', routingMode: 'HTTPS', certResolver: 'letsencrypt' }],
});
// containment lot C: the metrics port binds ONE address (METRICS_BIND_IP, default the loopback)
const bindings = (http: number, https: number, metricsIp = '127.0.0.1') => ({
  [`${http}/tcp`]: [{ HostIp: '', HostPort: String(http) }], [`${https}/tcp`]: [{ HostIp: '', HostPort: String(https) }], '8082/tcp': [{ HostIp: metricsIp, HostPort: '23100' }],
});
beforeEach(() => { calls.length = 0; deployError = null; existing = null; });

describe('(e) stale dead container', () => {
  it('Created container still bound to 80/443 while the DB says 8080/8443 → removed and recreated, never started as is', async () => {
    instance = master(8080, 8443); existing = { Id: 'c1', State: 'created' }; actualBindings = bindings(80, 443);
    await deployInstance('m1', async () => {});
    expect(calls).toEqual(['remove', 'create']);
  });
  it('Exited container with the same bindings → plain start (no recreate)', async () => {
    instance = master(8080, 8443); existing = { Id: 'c1', State: 'exited' }; actualBindings = bindings(8080, 8443);
    await deployInstance('m1', async () => {});
    expect(calls).toEqual(['start']);
  });
  it('containment lot C — a stopped container whose metrics were bound on every interface is recreated onto one address; a running one is left alone', async () => {
    instance = master(8080, 8443); existing = { Id: 'c1', State: 'exited' }; actualBindings = bindings(8080, 8443, '');
    await deployInstance('m1', async () => {});
    expect(calls).toEqual(['remove', 'create']);
  });
  it('a running container is left alone; no container → created', async () => {
    instance = master(80, 443); existing = { Id: 'c1', State: 'running' }; actualBindings = bindings(1, 2);
    await deployInstance('m1', async () => {});
    expect(calls).toEqual([]);
    existing = null;
    await deployInstance('m1', async () => {});
    expect(calls).toEqual(['create']);
  });
  it('bindingsMatch ignores key order and an empty HostIp, catches a changed port', () => {
    const want = { '80/tcp': [{ HostPort: '80' }], '8082/tcp': [{ HostPort: '23100' }] };
    expect(bindingsMatch({ '8082/tcp': [{ HostIp: '', HostPort: '23100' }], '80/tcp': [{ HostIp: '', HostPort: '80' }] }, want)).toBe(true);
    expect(bindingsMatch({ '80/tcp': [{ HostPort: '81' }], '8082/tcp': [{ HostPort: '23100' }] }, want)).toBe(false);
    expect(bindingsMatch(null, want)).toBe(false);
  });
});

describe('(d) a port already taken is named, not hidden', () => {
  const allocated = 'Failed to deploy: (HTTP code 500) server error - driver failed programming external connectivity on endpoint traefik-master (310b): Bind for 0.0.0.0:80 failed: port is already allocated';
  it('parses both Docker wordings, and nothing else', () => {
    expect(parsePortInUse(allocated)).toEqual({ port: 80, proto: 'tcp' });
    expect(parsePortInUse('Error starting userland proxy: listen tcp4 0.0.0.0:8443: bind: address already in use')).toEqual({ port: 8443, proto: 'tcp' });
    expect(parsePortInUse('listen udp 0.0.0.0:53: bind: address already in use')).toEqual({ port: 53, proto: 'udp' });
    expect(parsePortInUse('no such image: traefik:v9')).toBeNull();
  });
  it('POST deploy with port 80 taken → 409 PORT_IN_USE naming 80/tcp', async () => {
    instance = master(80, 443); deployError = new Error(allocated);
    const r = await request(app).post('/t/instances/m1/deploy').expect(409);
    expect(r.body).toMatchObject({ code: 'PORT_IN_USE', port: 80, proto: 'tcp' });
    expect(r.body.error).toMatch(/Port 80\/tcp is already in use/);
  });
  it('any other deploy failure stays a 500', async () => {
    instance = master(80, 443); deployError = new Error('Failed to deploy: no such image');
    expect((await request(app).post('/t/instances/m1/deploy').expect(500)).body.error).toBe('Failed to deploy instance');
  });
  it('a free host deploys as before → 200', async () => {
    instance = master(80, 443);
    await request(app).post('/t/instances/m1/deploy').expect(200);
  });
});
