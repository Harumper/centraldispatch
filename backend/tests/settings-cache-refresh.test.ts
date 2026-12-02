// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings cache — PATCH /settings/acme-email used to write the DB without refreshing the
 * (TTL-less) cache read by ~22 places: the old email stuck until an API restart. Real
 * appSettingsService (only Prisma is faked): read → PATCH → read sees the new email at once.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

let row: Record<string, unknown> = { id: 'default', acmeEmail: 'old@corp.test' };
const db = {
  appSettings: {
    findUnique: async () => ({ ...row }),
    upsert: async ({ update }: { update: Record<string, unknown> }) => { row = { ...row, ...update }; return { ...row }; },
    create: async () => ({ ...row }),
  },
  auditLog: { create: async () => ({}) },
  dnsCredential: { findUnique: async () => null },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains: async () => [] } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));

const { getSettings } = await import('../src/services/appSettingsService.js');
const settingsRoutes = (await import('../src/routes/settings.js')).default;
const app = express(); app.use(express.json()); app.use('/settings', settingsRoutes);

describe('settings cache refresh', () => {
  it('PATCH /settings/acme-email: the cached settings carry the NEW email immediately (no restart)', async () => {
    expect((await getSettings()).acmeEmail).toBe('old@corp.test'); // warm the cache
    await request(app).patch('/settings/acme-email').send({ email: 'new@corp.test' }).expect(200);
    expect((await getSettings()).acmeEmail).toBe('new@corp.test');
  });
});
