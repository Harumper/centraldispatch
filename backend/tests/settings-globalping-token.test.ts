// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * G1 — the Globalping token never leaves the API: stored ENCRYPTED on PUT, and every
 * settings response (GET and PUT echo) replaces it with globalpingTokenSet.
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const row: Record<string, unknown> = { id: 'default', acmeEmail: 'ops@corp.test', globalpingEnabled: true, globalpingTarget: 'cd.example', globalpingToken: 'enc:gp_secret' };
const upserts: Array<Record<string, unknown>> = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: {
    findUnique: async () => row,
    upsert: async ({ update }: { update: Record<string, unknown> }) => { upserts.push(update); return { ...row, ...update }; },
  },
  auditLog: { create: async () => ({}) },
  dnsCredential: { findUnique: async () => null },
} }));
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ refreshSettings: async () => row, getSettings: async () => row }));
jest.unstable_mockModule('../src/services/ovhService.js', () => ({ default: { listDomains: async () => [] } }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../src/utils/encryption.js', () => ({ encrypt: (v: string) => 'enc:' + v, decrypt: (v: string) => v.replace('enc:', '') }));

const settingsRoutes = (await import('../src/routes/settings.js')).default;
const app = express(); app.use(express.json()); app.use('/settings', settingsRoutes);

describe('settings responses', () => {
  it('GET: globalpingTokenSet=true, the token itself (even encrypted) absent', async () => {
    const r = await request(app).get('/settings').expect(200);
    expect(r.body.globalpingTokenSet).toBe(true);
    expect(r.body).not.toHaveProperty('globalpingToken');
    expect(JSON.stringify(r.body)).not.toContain('gp_secret');
  });
  it('PUT: a new token is stored ENCRYPTED, "" clears it, and the echo never carries it', async () => {
    const r = await request(app).put('/settings').send({ globalpingToken: 'fresh_token', globalpingEnabled: true }).expect(200);
    expect(upserts[0].globalpingToken).toBe('enc:fresh_token');
    expect(JSON.stringify(r.body)).not.toContain('fresh_token');
    expect(r.body.globalpingTokenSet).toBe(true);
    await request(app).put('/settings').send({ globalpingToken: '' }).expect(200);
    expect(upserts[1].globalpingToken).toBeNull();
  });
});
