// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit TLS, lot T5 — the services list carries WHETHER a cert agent runs on each backend (its id only),
 * only when the agents are enabled (AGENT_ENABLED) AND their module is part of the edition; otherwise the plain
 * backend, as before. Never the agent's token hash, fingerprints or version.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const presence = { value: true as unknown };
const db = { service: { findMany: jest.fn(async (_a: unknown): Promise<unknown[]> => []) } };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/utils/backendAgentInclude.js', () => ({ backendInclude: () => presence.value }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}) } }));
jest.unstable_mockModule('../src/routes/services/crud.js', () => ({ default: express.Router(), autoApplyForService: async () => {} }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({ cleanupOrphanEphemeralBackends: async () => 0 }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const services = (await import('../src/routes/services/services.js')).default;
const app = express(); app.use('/services', services);
const backendArg = () => (db.service.findMany.mock.calls[db.service.findMany.mock.calls.length - 1][0] as { include: { backends: { include: { backend: unknown } } } }).include.backends.include.backend;

describe('backend cert agent presence (T5)', () => {
  beforeEach(() => { db.service.findMany.mockClear(); delete process.env.AGENT_ENABLED; });

  it('the services list passes it to the query: with the agents, the backend comes with its agent\'s id; without, as before', async () => {
    presence.value = { include: { certAgent: { select: { id: true } } } };
    await request(app).get('/services').expect(200);
    expect(backendArg()).toEqual({ include: { certAgent: { select: { id: true } } } });
    presence.value = true;
    await request(app).get('/services').expect(200);
    expect(backendArg()).toBe(true);
  });
});
