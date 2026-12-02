// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Orphan routes — a service's routes must never outlive it nor route to a dead target:
 *  1. schema: Route.serviceId is ON DELETE CASCADE (it was SET NULL);
 *  2. generator: a route without a live service (orphan or archived service) is not emitted;
 *  3. handlers: archive keeps routes attached (no detach to NULL) and re-applies configs;
 *     permanent delete relies on the cascade; restore re-applies the configs of its routes.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { readFileSync } from 'node:fs';
import express from 'express';
import request from 'supertest';

const autoApplyConfig = jest.fn(async (_id: string) => ({ applied: true }));
const db = {
  service: {
    findUnique: jest.fn(async (_a: unknown): Promise<unknown> => null),
    update: jest.fn(async (a: { data: Record<string, unknown> }) => ({ id: 's1', ...a.data })),
    delete: jest.fn(async () => ({ id: 's1' })),
    findMany: jest.fn(async () => []),
  },
  route: { updateMany: jest.fn(async () => ({ count: 0 })), deleteMany: jest.fn(async () => ({ count: 0 })) },
  serviceBackend: { deleteMany: jest.fn(async () => ({ count: 0 })) },
  $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig } }));
jest.unstable_mockModule('../src/routes/services/crud.js', () => ({ default: express.Router(), autoApplyForService: async () => {} }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({ cleanupOrphanEphemeralBackends: async () => 0 }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', DELETE: 'DELETE', UPDATE: 'UPDATE' } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const services = (await import('../src/routes/services/services.js')).default;
const { generateDynamicConfig } = await import('../src/services/traefik/dynamicConfigGenerator.js');
const { LIVE_ROUTE_WHERE } = await import('../src/services/traefik/liveRoutes.js');
const app = express(); app.use(express.json()); app.use('/services', services);

const SERVICE = { id: 's1', name: 'courier', archivedAt: null, routes: [
  { id: 'r1', domain: { traefikId: 'inst-main' } }, { id: 'r2', domain: { traefikId: 'inst-main' } }, { id: 'r3', domain: { traefikId: 'inst-lab' } },
] };

describe('1. schema — Route.service cascades', () => {
  it('Route.serviceId relation is ON DELETE CASCADE', () => {
    const schema = readFileSync(new URL('../src/prisma/schema.prisma', import.meta.url), 'utf8');
    const route = schema.slice(schema.indexOf('model Route {'));
    const rel = /service\s+Service\?\s+@relation\(([^)]*)\)/.exec(route.slice(0, route.indexOf('\n}')))!;
    expect(rel).not.toBeNull();
    expect(rel[1]).toMatch(/onDelete:\s*Cascade/);
  });
});

const EPS = [{ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }, { name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS' }];
const svc = (over: Record<string, unknown> = {}) => ({
  lbStrategy: 'ROUND_ROBIN', lbPassHostHeader: true, lbStickySessions: false, lbCookieName: null, lbHealthCheck: false, lbHealthPath: null,
  lbHealthInterval: '10s', lbHealthTimeout: '3s', healthCheckMethod: 'TCP', insecureSkipVerify: false, archivedAt: null,
  backends: [{ port: 8080, protocol: 'http', weight: null, backend: { host: '10.0.0.5' } }], ...over,
});
const route = (id: string, name: string, service: unknown) => ({
  id, name, type: 'HTTP', subdomain: name, pathPrefix: null, serviceUrl: 'http://10.0.0.99:9999', tlsEnabled: true, certResolver: 'letsencrypt', priority: 0,
  stripPrefix: false, passHostHeader: true, websocket: false, responseTimeout: 0, middlewares: [], customHeaders: null, ipWhitelist: [], basicAuth: null, service,
});
const standalone = (routes: unknown[]) => ({
  role: 'DISPATCHER', parentId: null, children: [], entryPoints: EPS,
  domains: [{ name: 'example.net', certificateType: 'LETSENCRYPT', wwwRedirect: 'NONE', forceHttps: true, wildcardSans: [], routes }],
});

describe('2. generator — no route without a live service', () => {
  it('orphan (service null) and archived-service routes are skipped; the live one is emitted', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const http = (generateDynamicConfig(standalone([
      route('aaaaaaaa-1', 'courier', null),                                  // ghost of a deleted service
      route('bbbbbbbb-2', 'mail', svc({ archivedAt: new Date() })),          // archived service
      route('cccccccc-3', 'app', svc()),
    ]) as never, { globalSettings: null }) as { http: { routers: Record<string, unknown>; services: Record<string, unknown> } }).http;
    const routers = Object.keys(http.routers).filter(k => k.startsWith('router-'));
    expect(routers).toEqual(['router-app-cccccccc']);
    expect(Object.keys(http.services)).toEqual(['service-app-cccccccc']);
    expect(JSON.stringify(http)).not.toContain('10.0.0.99'); // the dead target is nowhere
    expect(warn.mock.calls.map(c => String(c[0]))).toEqual(expect.arrayContaining([expect.stringContaining('"courier"'), expect.stringContaining('"mail"')]));
    warn.mockRestore();
  });

  it('the DB-side filter used by buildConfigs excludes orphans and archived services', () => {
    expect(LIVE_ROUTE_WHERE).toEqual({ enabled: true, serviceId: { not: null }, service: { archivedAt: null } });
  });
});

describe('3. handlers', () => {
  beforeEach(() => {
    autoApplyConfig.mockClear(); db.route.updateMany.mockClear(); db.route.deleteMany.mockClear();
    db.service.update.mockClear(); db.service.delete.mockClear();
    db.service.findUnique.mockResolvedValue(SERVICE);
  });

  it('archive: routes stay attached (no serviceId=NULL detach), archivedAt set, each instance re-applied', async () => {
    const res = await request(app).delete('/services/s1').expect(200);
    expect(res.body).toEqual({ success: true, archived: true, routes: 3 });
    expect(db.route.updateMany).not.toHaveBeenCalled();
    expect(db.service.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { archivedAt: expect.any(Date) } });
    expect(autoApplyConfig.mock.calls.map(c => c[0]).sort()).toEqual(['inst-lab', 'inst-main']);
  });

  it('permanent delete: a single service.delete (the FK cascades routes and junctions)', async () => {
    await request(app).delete('/services/s1?permanent=true').expect(200);
    expect(db.service.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
    expect(db.route.updateMany).not.toHaveBeenCalled();
    expect(autoApplyConfig).toHaveBeenCalledTimes(2);
  });

  it('restore: archivedAt cleared and the instances of its routes re-applied (routes come back)', async () => {
    db.service.findUnique.mockResolvedValue({ ...SERVICE, archivedAt: new Date('2026-09-01') });
    const res = await request(app).post('/services/s1/restore').expect(200);
    expect(res.body.routes).toBe(3);
    expect(db.service.update).toHaveBeenCalledWith({ where: { id: 's1' }, data: { archivedAt: null } });
    expect(autoApplyConfig.mock.calls.map(c => c[0]).sort()).toEqual(['inst-lab', 'inst-main']);
  });
});
