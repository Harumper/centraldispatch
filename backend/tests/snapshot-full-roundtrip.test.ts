// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Snapshot round-trip: collector → restore must rebuild Domain, Backend, Service
 * and Route IDENTICAL to the original on every functional field (Json values
 * included, non-empty, no re-encoding). Runtime state and archivedAt are never
 * restored (a service comes back active); legacy snapshots fall back to defaults.
 * Prisma is an in-memory fake: findMany feeds the collector, create captures.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const NOW = new Date('2026-09-01T00:00:00Z');
const domain = {
  id: 'dom-1', name: 'lab.example.test', description: 'Lab', provider: 'OVH', syncStatus: 'OK', traefikId: 'inst-1',
  positionX: 120, positionY: 40, autoSync: true, lastSyncAt: NOW, syncError: null, forceHttps: false, wwwRedirect: 'TO_WWW',
  certificateType: 'LETSENCRYPT', wildcardSans: ['*.lab.example.test'], dnsCredentialId: 'ovh-1', createdAt: NOW, updatedAt: NOW,
};
const backend = {
  id: 'be-1', name: 'pve-host', host: '10.0.0.50', description: 'Proxmox', tags: ['infra'], ephemeral: true,
  reachable: false, lastCheckedAt: NOW, lastError: 'timeout', createdAt: NOW, updatedAt: NOW,
};
const service = {
  id: 'svc-1', name: 'pve', description: 'Proxmox UI', type: 'HTTP', loadBalancer: true, lbStrategy: 'WEIGHTED',
  lbStickySessions: true, lbCookieName: 'pve_sticky', lbHealthCheck: false, lbHealthPath: '/api2/json', lbHealthInterval: '30s',
  lbHealthTimeout: '5s', lbPassHostHeader: false, insecureSkipVerify: true,
  status: 'OFFLINE', lastCheckedAt: NOW, healthEndpoint: '/health', healthCheckMethod: 'GET', healthCheckInterval: 120, failCount: 3,
  positionX: 300, positionY: 80, tags: ['infra', 'prod'], environment: 'production', archivedAt: NOW, createdAt: NOW, updatedAt: NOW,
  backends: [{ id: 'j-1', serviceId: 'svc-1', backendId: 'be-1', port: 8006, protocol: 'https', weight: 3, healthy: false,
    lastHealthCheck: NOW, healthError: 'x509', createdAt: NOW, updatedAt: NOW, backend }],
};
const route = {
  id: 'r-1', name: 'pve', domainId: 'dom-1', serviceId: 'svc-1', type: 'HTTP', subdomain: 'pve', pathPrefix: '/ui',
  serviceUrl: 'https://10.0.0.50:8006', serviceName: 'pve', middlewares: ['secure-headers', { name: 'ratelimit', config: { average: 10 } }],
  tlsEnabled: true, certResolver: 'letsencrypt', priority: 42, enabled: false, stripPrefix: true, passHostHeader: false,
  websocket: true, customHeaders: { 'X-Forwarded-Proto': 'https', 'X-Lab': '1' }, basicAuth: 'admin:$apr1$hash', ipWhitelist: ['10.0.0.0/8', '192.168.1.0/24'],
  responseTimeout: 90, idleTimeout: 15, createdAt: NOW, updatedAt: NOW, domain: { name: 'lab.example.test' },
};

const creates: Record<string, Array<Record<string, unknown>>> = { domain: [], backend: [], service: [], route: [] };
const creator = (model: string) => jest.fn(async (args: { data: Record<string, unknown> }) => {
  creates[model].push(args.data); return { id: `${model}-new`, ...args.data };
});
const fakePrisma = {
  domain: { findMany: async () => [domain], create: creator('domain') },
  route: { findMany: async () => [route], create: creator('route') },
  service: { findMany: async () => [service], create: creator('service') },
  backend: { findMany: async () => [backend], create: creator('backend') },
  middlewarePreset: { findMany: async () => [] },
  dnsRecord: { findMany: async () => [] },
  traefikInstance: { findMany: async () => [], findUnique: async ({ where }: { where: { id: string } }) => (where.id === 'inst-1' ? { id: 'inst-1' } : null) },
  dnsCredential: { findUnique: async () => ({ id: 'ovh-1' }) },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));
jest.unstable_mockModule('../src/services/snapshot/matching.js', () => ({
  findInstanceByName: async () => null, findDomainByName: async () => null, findBackendByHost: async () => null,
  findServiceByIdentity: async () => null, findRouteByIdentity: async () => null, findMiddlewarePresetByName: async () => null,
  sanitizeBackendName: (host: string) => host,
}));

const { collectSnapshot } = await import('../src/services/snapshot/snapshotCollector.js');
const { restoreDomain, restoreBackend, restoreService, restoreRoute } = await import('../src/services/snapshot/recordRestorers.js');

const ctx = () => ({
  options: { dryRun: false, strategy: 'merge' },
  counter: { created: 0, skipped: 0, updated: 0, errors: 0 },
  ids: { domains: new Map<string, string>(), services: new Map<string, string>() },
});
const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map(k => [k, o[k]]));

async function restoreAll(payload: Record<string, Array<Record<string, unknown>>>) {
  const c = ctx();
  for (const raw of payload.domains) await restoreDomain(raw, c as never);
  for (const raw of payload.backends) await restoreBackend(raw, c as never);
  for (const raw of payload.services) await restoreService(raw, c as never);
  for (const raw of payload.routes) await restoreRoute(raw, c as never);
  return c;
}

beforeEach(() => { for (const k of Object.keys(creates)) creates[k] = []; });

describe('snapshot round-trip', () => {
  it('rebuilds domain, backend, service and route identical on every functional field', async () => {
    const { payload } = await collectSnapshot('config');
    // The snapshot is JSON on disk: serialize to catch any non-JSON leftovers.
    const fromDisk = JSON.parse(JSON.stringify(payload));
    await restoreAll(fromDisk);

    const DOMAIN = ['name', 'description', 'provider', 'certificateType', 'traefikId', 'wildcardSans', 'wwwRedirect', 'forceHttps', 'autoSync', 'positionX', 'positionY', 'dnsCredentialId'];
    expect(pick(creates.domain[0], DOMAIN)).toEqual(pick(domain, DOMAIN));

    const BACKEND = ['name', 'host', 'description', 'tags', 'ephemeral'];
    expect(pick(creates.backend[0], BACKEND)).toEqual(pick(backend, BACKEND));

    const SERVICE = ['name', 'description', 'type', 'loadBalancer', 'lbStrategy', 'lbStickySessions', 'lbCookieName', 'lbHealthCheck', 'lbHealthPath',
      'lbHealthInterval', 'lbHealthTimeout', 'lbPassHostHeader', 'insecureSkipVerify', 'healthEndpoint', 'healthCheckMethod', 'healthCheckInterval',
      'tags', 'environment', 'positionX', 'positionY'];
    expect(pick(creates.service[0], SERVICE)).toEqual(pick(service, SERVICE));
    expect(creates.service[0].backends).toEqual({ create: [{ backendId: 'backend-new', port: 8006, protocol: 'https', weight: 3 }] });

    const ROUTE = ['name', 'type', 'subdomain', 'pathPrefix', 'serviceUrl', 'serviceName', 'enabled', 'tlsEnabled', 'stripPrefix', 'websocket', 'certResolver',
      'priority', 'passHostHeader', 'middlewares', 'customHeaders', 'basicAuth', 'ipWhitelist', 'responseTimeout', 'idleTimeout'];
    expect(pick(creates.route[0], ROUTE)).toEqual(pick(route, ROUTE));
    expect(creates.route[0]).toMatchObject({ domainId: 'domain-new', serviceId: 'service-new' });
  });

  it('never restores runtime state, metadata or archivedAt — an archived service comes back active', async () => {
    const { payload } = await collectSnapshot('config');
    await restoreAll(JSON.parse(JSON.stringify(payload)));

    for (const k of ['id', 'createdAt', 'updatedAt', 'status', 'lastCheckedAt', 'failCount', 'archivedAt']) expect(creates.service[0]).not.toHaveProperty(k);
    for (const k of ['id', 'reachable', 'lastCheckedAt', 'lastError']) expect(creates.backend[0]).not.toHaveProperty(k);
    for (const k of ['id', 'syncStatus', 'lastSyncAt', 'syncError']) expect(creates.domain[0]).not.toHaveProperty(k);
    const junction = (creates.service[0].backends as { create: Array<Record<string, unknown>> }).create[0];
    for (const k of ['healthy', 'lastHealthCheck', 'healthError']) expect(junction).not.toHaveProperty(k);
    expect(payload.services![0]).not.toHaveProperty('archivedAt');
  });

  it('legacy snapshot without the new fields → restores without error, Prisma defaults apply', async () => {
    const c = ctx();
    await restoreDomain({ name: 'old.example.test' }, c as never);
    await restoreBackend({ host: '10.0.0.9' }, c as never);
    await restoreService({ name: 'old', type: 'HTTP', backends: [{ host: '10.0.0.9', port: 80, protocol: 'http' }] }, c as never);
    await restoreRoute({ name: 'old', domainName: 'old.example.test', subdomain: '@', serviceUrl: 'http://10.0.0.9:80', serviceName: 'old' }, c as never);

    expect(c.counter.created).toBe(4);
    for (const k of ['healthEndpoint', 'healthCheckMethod', 'healthCheckInterval', 'tags', 'environment', 'positionX', 'positionY']) expect(creates.service[0][k]).toBeUndefined();
    for (const k of ['priority', 'passHostHeader', 'middlewares', 'customHeaders', 'basicAuth', 'ipWhitelist', 'responseTimeout', 'idleTimeout']) expect(creates.route[0][k]).toBeUndefined();
    expect(creates.backend[0].ephemeral).toBeUndefined();
  });

  it('a JSON null customHeaders is left to the column default, not double-encoded', async () => {
    const c = ctx();
    await restoreDomain({ name: 'lab.example.test' }, c as never);
    await restoreRoute({ name: 'r', domainName: 'lab.example.test', subdomain: 'r', serviceUrl: 'http://x:1', customHeaders: null, middlewares: [] }, c as never);
    expect(creates.route[0].customHeaders).toBeUndefined();
    expect(creates.route[0].middlewares).toEqual([]);
  });
});
