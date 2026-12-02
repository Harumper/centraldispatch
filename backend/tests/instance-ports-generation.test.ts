// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Setup P1 — robust ports.
 *  (a) a parentless instance is created WITH real web/websecure entry points on its ports;
 *  (a+4) whatever the ports, every host port is published to the same container port, where
 *        the static config makes Traefik listen (8080/8443 reachable, not "started but dead");
 *  (b) entry-point-less instances: fallback httpPort:httpPort, coherent with the static config;
 *  non-regression: a fresh 80/443 Master yields the exact static config of the former fallback;
 *  editing the ports moves the web/websecure entry points that followed them.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Row = Record<string, unknown>;
const created: Row[] = [];
const epMoves: Row[] = [];
let stored: Row | null = null;
const db = {
  $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
  traefikInstance: {
    findMany: async () => [],
    findUnique: async () => stored,
    create: async ({ data }: { data: Row }) => { created.push(data); return { id: 'new', ...data }; },
    update: async ({ data }: { data: Row }) => ({ ...stored, ...data }),
  },
  entryPoint: { update: async (arg: Row) => { epMoves.push(arg); return arg; } },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE' }, AuditCategory: { TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}), markConfigDirty: async () => {}, autoApplyAllDirty: async () => {} } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ resolveTraefikImage: async () => 'traefik:test' }));

const ports = await import('../src/services/traefik/portBindings.js');
const { generateDockerCompose } = await import('../src/services/traefik/composeGenerator.js');
const { generateStaticConfig } = await import('../src/services/traefik/staticConfigGenerator.js');
const mutations = (await import('../src/routes/traefik/instanceMutations.js')).default;
const app = express(); app.use(express.json()); app.use('/t', mutations);

beforeEach(() => { created.length = 0; epMoves.length = 0; stored = null; });

const base = { id: 'm1', name: 'edge', containerName: 'traefik-edge', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: null, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null, config: null, domains: [], children: [] };
/** Entry point rows as the DB returns them after creation (timeouts null = defaults). */
const asDb = (rows: Row[]) => rows.map((r) => ({ proxyProtocol: false, certResolver: null, readTimeoutSec: null, writeTimeoutSec: null, idleTimeoutSec: null, ...r }));
const created80 = asDb(ports.defaultEntryPointRows({ httpPort: 80, httpsPort: 443 }, { certResolver: 'letsencrypt', forwardedHeaders: false }));
const eps = (cfg: Row) => cfg.entryPoints as Record<string, { address: string }>;
const listenPorts = (cfg: Row) => Object.entries(eps(cfg)).filter(([n]) => n !== 'metrics').map(([, v]) => Number(v.address.replace(/^:/, '').split('/')[0])).sort();

describe('(a) creation creates real entry points', () => {
  it('Master on 8080/8443 → web:8080 + websecure:8443 (resolver on websecure), no forwarded headers', async () => {
    await request(app).post('/t/instances').send({ name: 'edge', role: 'MASTER', httpPort: 8080, httpsPort: 8443, metricsPort: 23150 }).expect(201);
    const rows = (created[0].entryPoints as { create: Row[] }).create;
    expect(rows.map((r) => [r.name, r.port, r.routingMode, r.certResolver, r.forwardedHeaders])).toEqual([
      ['web', 8080, 'HTTP', undefined, false], ['websecure', 8443, 'HTTPS', 'letsencrypt', false],
    ]);
  });
  it('standalone dispatcher → entry points WITHOUT resolver (still does not emit ACME); internal dispatcher → none', async () => {
    await request(app).post('/t/instances').send({ name: 'solo', role: 'DISPATCHER', parentId: null, httpPort: 8081, httpsPort: 8444, metricsPort: 23151 }).expect(201);
    expect((created[0].entryPoints as { create: Row[] }).create.map((r) => r.certResolver ?? null)).toEqual([null, null]);
    stored = { id: 'm1', role: 'MASTER' };
    await request(app).post('/t/instances').send({ name: 'inner', role: 'DISPATCHER', parentId: 'm1', metricsPort: 23152 }).expect(201);
    expect(created[1].entryPoints).toBeUndefined();
  });
});

describe('(a+4) published ports = ports Traefik listens on', () => {
  it('Master 8080/8443 with its created entry points: compose 8080:8080 / 8443:8443, static :8080 / :8443', async () => {
    const inst = { ...base, httpPort: 8080, httpsPort: 8443, entryPoints: asDb(ports.defaultEntryPointRows({ httpPort: 8080, httpsPort: 8443 }, { certResolver: 'letsencrypt', forwardedHeaders: false })) };
    const c = await generateDockerCompose(inst as never, '/cfg', {});
    expect(c.services['traefik-edge'].ports).toEqual(['8080:8080', '8443:8443']);
    expect(listenPorts(generateStaticConfig(inst as never, null))).toEqual([8080, 8443]);
    expect(ports.dockerPortConfig(inst).PortBindings).toEqual({ '8080/tcp': [{ HostPort: '8080' }], '8443/tcp': [{ HostPort: '8443' }] });
  });
  it('(b) entry-point-less instance on 8080/8443: fallback 8080:8080 (was 8080:80, nothing listened there)', async () => {
    const inst = { ...base, httpPort: 8080, httpsPort: 8443, entryPoints: [] };
    const c = await generateDockerCompose(inst as never, '/cfg', {});
    expect(c.services['traefik-edge'].ports).toEqual(['8080:8080', '8443:8443']);
    const published = ports.portMappings(inst).map((m) => m.containerPort).sort();
    expect(published).toEqual(listenPorts(generateStaticConfig(inst as never, null)));
  });
  it('dashboard stays loopback-only; metrics bound to ONE address (containment lot C: loopback by default); internal dispatchers publish only metrics', () => {
    expect(ports.composePorts({ ...base, dashboardPort: 9000, metricsPort: 23101, entryPoints: [] })).toEqual(['80:80', '443:443', '127.0.0.1:9000:8080', '127.0.0.1:23101:8082']);
    const inner = { ...base, role: 'DISPATCHER', parentId: 'm1', metricsPort: 23102, entryPoints: [] };
    expect(ports.composePorts(inner)).toEqual(['127.0.0.1:23102:8082']);
    expect(ports.dockerPortConfig(inner)).toEqual({ ExposedPorts: { '80/tcp': {}, '8082/tcp': {} }, PortBindings: { '8082/tcp': [{ HostIp: '127.0.0.1', HostPort: '23102' }] } });
    // METRICS_BIND_IP: the LAN address Prometheus scrapes; anything but an IPv4 falls back to the loopback
    process.env.METRICS_BIND_IP = '192.168.1.20';
    expect(ports.composePorts(inner)).toEqual(['192.168.1.20:23102:8082']);
    process.env.METRICS_BIND_IP = '0.0.0.0:x';
    expect(ports.composePorts(inner)).toEqual(['127.0.0.1:23102:8082']);
    delete process.env.METRICS_BIND_IP;
  });
});

describe('non-regression: a fresh 80/443 Master', () => {
  it('same static entry points as the former fallback, same 80:80 / 443:443 publication', async () => {
    const before = generateStaticConfig({ ...base, entryPoints: [] } as never, null);
    const after = generateStaticConfig({ ...base, entryPoints: created80 } as never, null);
    expect(eps(after)).toEqual(eps(before));
    expect(ports.composePorts({ ...base, entryPoints: created80 })).toEqual(['80:80', '443:443']);
  });
});

describe('editing the ports moves the entry points that followed them', () => {
  const withEps = () => ({ ...base, entryPoints: [{ id: 'w', name: 'web', port: 80, transport: 'TCP' }, { id: 's', name: 'websecure', port: 443, transport: 'TCP' }, { id: 'x', name: 'dns', port: 53, transport: 'UDP' }] });
  it('pure rule: web/websecure on the old ports follow; a moved or extra entry point is left alone', () => {
    expect(ports.followedEntryPointPorts(withEps(), { httpPort: 8080, httpsPort: 8443 })).toEqual([{ id: 'w', port: 8080 }, { id: 's', port: 8443 }]);
    expect(ports.followedEntryPointPorts({ ...withEps(), entryPoints: [{ id: 'w', name: 'web', port: 81 }] }, { httpPort: 8080 })).toEqual([]);
    expect(ports.followedEntryPointPorts(withEps(), { name: 'x' } as never)).toEqual([]);
  });
  it('PUT httpPort 8080 → the web entry point is updated in the same transaction', async () => {
    stored = withEps();
    await request(app).put('/t/instances/m1').send({ httpPort: 8080 }).expect(200);
    expect(epMoves).toEqual([{ where: { id: 'w' }, data: { port: 8080 } }]);
  });
});
