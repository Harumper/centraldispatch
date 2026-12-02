// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup P2 — host ports pre-check against EVERY running container (not only our DB instances).
 *  - the listing sees a foreign container on 80, labels our own containers with their instance,
 *    dedupes IPv4/IPv6, ignores unpublished ports, and leaves out the instance being deployed;
 *  - deploy: a port held by another container → 409 HOST_PORT_IN_USE naming the port and the
 *    owner (foreign container or our instance) BEFORE the bind is tried; a free host deploys;
 *    redeploying an instance never conflicts with its own container; a Docker listing failure
 *    never blocks the deploy.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, unknown>;
type Info = { Id: string; Names: string[]; Ports: Array<{ PublicPort?: number; PrivatePort: number; Type: string; IP?: string }> };
let containers: Info[] = [];
let listFails = false;
let instance: Row = {};
const deployCalls: string[] = [];
const docker = { listContainers: async () => { if (listFails) throw new Error('socket proxy down'); return containers; } };
const db = {
  traefikInstance: { findMany: async () => [{ name: 'edge', containerName: 'traefik-edge' }, { name: 'web', containerName: 'traefik-web' }], findUnique: async () => instance, update: async () => instance },
  appSettings: { findUnique: async () => ({ acmeEmail: 'ops@corp.test' }) },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ docker, findContainerByName: async () => null, CONFIG_BASE_PATH: '/tmp' }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { DEPLOY: 'DEPLOY' }, AuditCategory: { TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { deployInstance: async (id: string) => { deployCalls.push(id); return { success: true, message: 'Instance deployed' }; } } }));
jest.unstable_mockModule('../src/services/validationService.js', () => ({ default: { validateBeforeDeployment: async () => ({ valid: true, warnings: [] }) } }));
jest.unstable_mockModule('../src/services/containerUpdateService.js', () => ({ startUpdateJob: async () => ({}) }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const { listHostPorts, findHostPortConflicts } = await import('../src/services/traefik/hostPorts.js');
const deployment = (await import('../src/routes/traefik/deployment.js')).default;
const hostPortsRouter = (await import('../src/routes/traefik/hostPorts.js')).default;
const app = express(); app.use(express.json()); app.use('/t', deployment); app.use('/t', hostPortsRouter);

const foreign80: Info = { Id: 'f', Names: ['/other-proxy'], Ports: [{ PublicPort: 80, PrivatePort: 80, Type: 'tcp', IP: '0.0.0.0' }, { PublicPort: 80, PrivatePort: 80, Type: 'tcp', IP: '::' }, { PrivatePort: 9000, Type: 'tcp' }] };
const own = (http: number): Info => ({ Id: 'o', Names: ['/traefik-edge'], Ports: [{ PublicPort: http, PrivatePort: http, Type: 'tcp', IP: '0.0.0.0' }] });
const web443: Info = { Id: 'w', Names: ['/traefik-web'], Ports: [{ PublicPort: 443, PrivatePort: 443, Type: 'tcp', IP: '0.0.0.0' }] };
const master = (http = 80, https = 443): Row => ({
  id: 'm1', name: 'edge', containerName: 'traefik-edge', role: 'MASTER', parentId: null, httpPort: http, httpsPort: https,
  dashboardPort: null, metricsPort: null, config: null, domains: [], entryPoints: [{ port: http, transport: 'TCP', routingMode: 'HTTP' }, { port: https, transport: 'TCP', routingMode: 'HTTPS' }],
});
beforeEach(() => { containers = []; listFails = false; deployCalls.length = 0; });

describe('listing the host ports of every running container', () => {
  it('foreign container on 80 seen once (IPv4+IPv6), unpublished port ignored, our container labelled, excluded one left out', async () => {
    containers = [foreign80, own(80), web443];
    expect(await listHostPorts({ excludeContainer: 'traefik-edge' })).toEqual([
      { port: 80, proto: 'tcp', container: 'other-proxy', instance: null },
      { port: 443, proto: 'tcp', container: 'traefik-web', instance: 'web' },
    ]);
  });
  it('the instance being redeployed never conflicts with its own container', async () => {
    containers = [own(80)];
    expect(await findHostPortConflicts(master() as never)).toEqual([]);
  });
  it('GET /host-ports returns the ports, minus the excluded instance\'s container', async () => {
    containers = [foreign80, own(80)]; instance = { containerName: 'traefik-edge' };
    const r = await request(app).get('/t/host-ports?excludeInstanceId=m1').expect(200);
    expect(r.body.ports).toEqual([{ port: 80, proto: 'tcp', container: 'other-proxy', instance: null }]);
  });
});

describe('deploy pre-check', () => {
  it('a foreign container on 80 → 409 naming the port and the container, BEFORE any deploy attempt', async () => {
    containers = [foreign80]; instance = master();
    const r = await request(app).post('/t/instances/m1/deploy').expect(409);
    expect(r.body.code).toBe('HOST_PORT_IN_USE');
    expect(r.body.error).toMatch(/80\/tcp \(container "other-proxy"\)/);
    expect(deployCalls).toEqual([]);
  });
  it('one of our instances holds 443 → the message names the instance', async () => {
    containers = [web443]; instance = master();
    expect((await request(app).post('/t/instances/m1/deploy').expect(409)).body.error).toMatch(/443\/tcp \(instance "web"\)/);
  });
  it('free host, or only its own container running → deployed (no false positive)', async () => {
    instance = master(8080, 8443); containers = [foreign80, own(8080)];
    await request(app).post('/t/instances/m1/deploy').expect(200);
    expect(deployCalls).toEqual(['m1']);
  });
  it('the Docker listing fails → the deploy is not blocked', async () => {
    listFails = true; instance = master();
    await request(app).post('/t/instances/m1/deploy').expect(200);
  });
});
