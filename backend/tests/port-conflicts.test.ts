// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B — host-port conflicts (single Docker host): published ports mirror composeGenerator
 * (internal dispatchers publish only metrics; entry points replace http/https when present);
 * instance create/update and entry point create/update answer 409 PORT_CONFLICT listing the
 * clashing ports and instances. An internal dispatcher never conflicts on 80/443.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Inst = { id: string; name: string; role: string; parentId: string | null; httpPort: number; httpsPort: number; dashboardPort: number | null; metricsPort: number | null; entryPoints: Array<{ id?: string; port: number; transport: string }>; children?: unknown[] };
let instances: Inst[] = [];
const created: Array<Record<string, unknown>> = [];
const epCreated: Array<Record<string, unknown>> = [];
const db = {
  $transaction: async (ops: Array<Promise<unknown>>) => Promise.all(ops),
  domain: { findMany: async () => [] }, // Track 1 lot 2-bis: the role/parent guard looks for Dispatcher-terminated domains (none here)
  traefikInstance: {
    findMany: async ({ where }: { where: { id?: { not: string } } }) => instances.filter(i => !where.id || i.id !== where.id.not),
    findUnique: async ({ where }: { where: { id: string } }) => { const i = instances.find(x => x.id === where.id); return i ? { ...i, children: i.children ?? [], parent: null } : null; },
    create: async ({ data }: { data: Record<string, unknown> }) => { created.push(data); return { id: 'new', ...data }; },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => ({ ...instances.find(i => i.id === where.id), ...data }),
  },
  entryPoint: {
    findUnique: async ({ where }: { where: { id: string } }) => { for (const i of instances) { const ep = i.entryPoints.find(e => e.id === where.id); if (ep) return { ...ep, traefikId: i.id }; } return null; },
    create: async ({ data }: { data: Record<string, unknown> }) => { epCreated.push(data); return { id: 'ep-new', ...data }; },
    update: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'ep', ...data }),
  },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: { CREATE: 'CREATE', UPDATE: 'UPDATE', DELETE: 'DELETE' }, AuditCategory: { TRAEFIK: 'TRAEFIK' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}), markConfigDirty: async () => {}, autoApplyAllDirty: async () => {} } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/middleware/validateBody.js', () => ({ validateBody: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const { publishedPorts } = await import('../src/services/traefik/portConflicts.js');
const mutations = (await import('../src/routes/traefik/instanceMutations.js')).default;
const entrypoints = (await import('../src/routes/traefik/entrypoints.js')).default;
const app = express(); app.use(express.json()); app.use('/t', mutations); app.use('/t', entrypoints);

const master = (): Inst => ({ id: 'm1', name: 'edge', role: 'MASTER', parentId: null, httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: 23101, entryPoints: [] });
beforeEach(() => { instances = [master()]; created.length = 0; epCreated.length = 0; });

describe('publishedPorts mirrors composeGenerator', () => {
  it('exposed: http/https (or entry points) + dashboard + metrics; internal dispatcher: metrics only', () => {
    expect(publishedPorts(master())).toEqual([{ port: 80, proto: 'tcp' }, { port: 443, proto: 'tcp' }, { port: 23101, proto: 'tcp' }]);
    expect(publishedPorts({ ...master(), entryPoints: [{ port: 8443, transport: 'TCP' }, { port: 53, transport: 'UDP' }], dashboardPort: 9000 }))
      .toEqual([{ port: 8443, proto: 'tcp' }, { port: 53, proto: 'udp' }, { port: 9000, proto: 'tcp' }, { port: 23101, proto: 'tcp' }]);
    expect(publishedPorts({ ...master(), role: 'DISPATCHER', parentId: 'm1', metricsPort: 23102 })).toEqual([{ port: 23102, proto: 'tcp' }]);
  });
});

describe('instance create', () => {
  it('a standalone dispatcher on 80/443 next to the Master → 409 PORT_CONFLICT naming the ports and the Master; nothing created', async () => {
    const r = await request(app).post('/t/instances').send({ name: 'lonely', role: 'DISPATCHER', parentId: null, httpPort: 80, httpsPort: 443, metricsPort: 23150 }).expect(409);
    expect(r.body.code).toBe('PORT_CONFLICT');
    expect(r.body.conflicts).toEqual([{ port: 80, proto: 'tcp', instance: 'edge' }, { port: 443, proto: 'tcp', instance: 'edge' }]);
    expect(r.body.error).toMatch(/80\/tcp \(edge\), 443\/tcp \(edge\)/);
    expect(created).toEqual([]);
  });
  it('an internal dispatcher (parent = Master) never clashes on 80/443 → created; a second Master on other ports → created', async () => {
    await request(app).post('/t/instances').send({ name: 'inner', role: 'DISPATCHER', parentId: 'm1', metricsPort: 23151 }).expect(201);
    await request(app).post('/t/instances').send({ name: 'edge2', role: 'MASTER', httpPort: 8080, httpsPort: 8443, metricsPort: 23152 }).expect(201);
    expect(created).toHaveLength(2);
  });
  it('a metrics port already used → conflict too', async () => {
    const r = await request(app).post('/t/instances').send({ name: 'x', role: 'DISPATCHER', parentId: 'm1', metricsPort: 23101 }).expect(409);
    expect(r.body.conflicts).toEqual([{ port: 23101, proto: 'tcp', instance: 'edge' }]);
  });
});

describe('instance update', () => {
  beforeEach(() => { instances.push({ id: 'd1', name: 'inner', role: 'DISPATCHER', parentId: 'm1', httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: 23102, entryPoints: [] }); });
  it('detaching an internal dispatcher (parentId → null) would publish 80/443 → 409', async () => {
    expect((await request(app).put('/t/instances/d1').send({ parentId: null }).expect(409)).body.code).toBe('PORT_CONFLICT');
  });
  it('a rename never trips the check (legacy conflicting data does not block unrelated edits)', async () => {
    instances.push({ id: 'legacy', name: 'legacy', role: 'DISPATCHER', parentId: null, httpPort: 80, httpsPort: 443, dashboardPort: null, metricsPort: null, entryPoints: [] });
    await request(app).put('/t/instances/legacy').send({ name: 'renamed' }).expect(200);
  });
});

describe('entry points', () => {
  it('adding an entry point on a port another instance publishes → 409; a free one → created', async () => {
    instances.push({ id: 's1', name: 'solo', role: 'DISPATCHER', parentId: null, httpPort: 8080, httpsPort: 8443, dashboardPort: null, metricsPort: null, entryPoints: [] });
    expect((await request(app).post('/t/instances/s1/entrypoints').send({ name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP' }).expect(409)).body.conflicts)
      .toEqual([{ port: 80, proto: 'tcp', instance: 'edge' }]);
    expect(epCreated).toEqual([]);
    await request(app).post('/t/instances/s1/entrypoints').send({ name: 'web', port: 8080, transport: 'TCP', routingMode: 'HTTP' }).expect(201);
  });
  it('moving an entry point onto a taken port → 409', async () => {
    instances.push({ id: 's1', name: 'solo', role: 'DISPATCHER', parentId: null, httpPort: 8080, httpsPort: 8443, dashboardPort: null, metricsPort: null, entryPoints: [{ id: 'e1', port: 8080, transport: 'TCP' }] });
    expect((await request(app).put('/t/instances/s1/entrypoints/e1').send({ port: 443 }).expect(409)).body.code).toBe('PORT_CONFLICT');
  });
});
