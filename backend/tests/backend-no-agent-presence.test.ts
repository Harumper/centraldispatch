// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Retrait de l'agent (lot 3) — the services list reads the plain backend: no cert agent presence any more, even
 * with AGENT_ENABLED set (the T5 include and its helper are gone).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const db = { service: { findMany: jest.fn(async (_a: unknown): Promise<unknown[]> => []) } };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db, prisma: db }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { autoApplyConfig: async () => ({}) } }));
jest.unstable_mockModule('../src/routes/services/crud.js', () => ({ default: express.Router(), autoApplyForService: async () => {} }));
jest.unstable_mockModule('../src/routes/services/backendHelpers.js', () => ({ cleanupOrphanEphemeralBackends: async () => 0 }));
jest.unstable_mockModule('../src/utils/audit.js', () => ({ logAudit: async () => {}, AuditAction: {} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const services = (await import('../src/routes/services/services.js')).default;
const app = express(); app.use('/services', services);
const backendArg = () => (db.service.findMany.mock.calls[db.service.findMany.mock.calls.length - 1][0] as { include: { backends: { include: { backend: unknown } } } }).include.backends.include.backend;

describe('no cert agent presence on the services list (retrait de l\'agent, lot 3)', () => {
  beforeEach(() => { db.service.findMany.mockClear(); delete process.env.AGENT_ENABLED; });

  it('the backend comes plain — with or without AGENT_ENABLED', async () => {
    await request(app).get('/services').expect(200);
    expect(backendArg()).toBe(true);
    process.env.AGENT_ENABLED = 'true';
    await request(app).get('/services').expect(200);
    expect(backendArg()).toBe(true);
  });
});
