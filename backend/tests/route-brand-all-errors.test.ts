// SPDX-License-Identifier: AGPL-3.0-or-later
/** brandAllErrors goes through the route API's field whitelist on create AND update (never dropped). */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const writes: Array<{ op: string; data: Record<string, unknown> }> = [];
const DOMAIN = { id: '11111111-1111-4111-8111-111111111111', name: 'lab.example.test', traefikId: null };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  route: {
    create: async ({ data }: { data: Record<string, unknown> }) => { writes.push({ op: 'create', data }); return { id: 'r1', ...data, domain: DOMAIN }; },
    update: async ({ data }: { data: Record<string, unknown> }) => { writes.push({ op: 'update', data }); return { id: 'r1', ...data, domain: DOMAIN }; },
    findUnique: async () => ({ id: 'r1', domainId: DOMAIN.id, subdomain: 'www', pathPrefix: null, type: 'HTTP', domain: DOMAIN }),
  },
  service: { create: async () => ({ id: 's1', name: 'auto' }) },
} }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { CREATE: 'C', UPDATE: 'U', DELETE: 'D' }, AuditCategory: { CONFIG: 'CONFIG', TRAEFIK: 'T' } }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}) } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/routes/routes/routeHelpers.js', () => ({ validateServiceUrl: (u: string) => u, autoRedeployWafIfNeeded: () => undefined, findDuplicateRoute: async () => null }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({ normalizeBackends: async () => [] }));

const routes = (await import('../src/routes/routes/routeCrud.js')).default;
const app = express(); app.use(express.json()); app.use('/routes', routes);

describe('route API — brandAllErrors', () => {
  it('create: kept when true, false by default', async () => {
    await request(app).post('/routes').send({ name: 'www', domainId: DOMAIN.id, serviceUrl: 'http://10.0.0.5:8080', subdomain: 'www', brandAllErrors: true });
    await request(app).post('/routes').send({ name: 'api', domainId: DOMAIN.id, serviceUrl: 'http://10.0.0.5:8080', subdomain: 'api' });
    expect(writes.filter((w) => w.op === 'create').map((w) => w.data.brandAllErrors)).toEqual([true, false]);
  });
  it('update: forwarded', async () => {
    await request(app).put('/routes/r1').send({ brandAllErrors: true });
    expect(writes.find((w) => w.op === 'update')?.data.brandAllErrors).toBe(true);
  });
});
