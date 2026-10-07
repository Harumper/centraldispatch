// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN L1 — /api/vpn routes: view passthrough, strict body validation, invalid range → 400
 * with the preflight, and the module is gated by VPN_ENABLED (features util).
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';

class VpnSaveError extends Error { constructor(public preflight: unknown, public code = 'INVALID_RANGE') { super('x'); } }
const view = { cidr: '10.88.0.0/16', publicHost: null, initialized: false, container: 'absent', interfaceUp: null };
const save = jest.fn(async ({ cidr }: { cidr: string }) => {
  if (cidr.startsWith('100.')) throw new VpnSaveError({ problem: 'cgnat' });
  if (cidr.startsWith('10.66.')) throw new VpnSaveError(undefined, 'RANGE_LOCKED');
  return { ...view, cidr };
});
jest.unstable_mockModule('../../src/ee/vpn/vpnService.js', () => ({
  default: { getView: async () => view, save, preflight: async () => ({ valid: true }), reload: async () => view }, VpnSaveError,
}));
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next() }));
jest.unstable_mockModule('../../src/utils/audit.js', () => ({ logAudit: async () => undefined, AuditAction: { UPDATE: 'UPDATE' }, AuditCategory: { SYSTEM: 'SYSTEM' } }));

const routes = (await import('../../src/ee/vpn/vpnRoutes.js')).default;
const app = express(); app.use(express.json()); app.use('/vpn', routes);

describe('/api/vpn', () => {
  it('GET returns the view', async () => {
    expect((await request(app).get('/vpn').expect(200)).body).toEqual(view);
  });
  it('PUT: strict schema (unknown field, bad endpoint) → 400', async () => {
    await request(app).put('/vpn').send({ cidr: '10.88.0.0/16', caKey: 'x' }).expect(400);
    // The public NAME only: a port in the field is refused (it is VPN_PUBLIC_PORT in the .env).
    await request(app).put('/vpn').send({ cidr: '10.88.0.0/16', publicHost: 'vpn.example.test:4242' }).expect(400);
    await request(app).put('/vpn').send({ cidr: '10.88.0.0/16', publicEndpoint: 'vpn.example.test:4242' }).expect(400); // old field: strict
    await request(app).put('/vpn').send({ cidr: '10.88.0.0/16', publicHost: 'vpn.example.test' }).expect(200);
  });
  it('PUT: an invalid range → 400 carrying the preflight', async () => {
    const r = await request(app).put('/vpn').send({ cidr: '100.96.0.0/16' }).expect(400);
    expect(r.body).toMatchObject({ code: 'INVALID_RANGE', preflight: { problem: 'cgnat' } });
  });
  it('PUT: a locked range (remote backends exist) → 409 RANGE_LOCKED, not "invalid"', async () => {
    const r = await request(app).put('/vpn').send({ cidr: '10.66.0.0/16' }).expect(409);
    expect(r.body).toEqual({ error: 'The VPN range is locked: remote backends exist', code: 'RANGE_LOCKED' });
  });
});

describe('VPN_ENABLED gate', () => {
  it('off unless exactly "true"', async () => {
    const { isVpnEnabled } = await import('../../src/utils/features.js');
    for (const v of [undefined, '', 'false', '1', 'TRUE']) {
      if (v === undefined) delete process.env.VPN_ENABLED; else process.env.VPN_ENABLED = v;
      expect(isVpnEnabled()).toBe(false);
    }
    process.env.VPN_ENABLED = 'true';
    expect(isVpnEnabled()).toBe(true);
    delete process.env.VPN_ENABLED;
  });
});
