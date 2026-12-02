// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-1 — /api/cert-manager/certificates over HTTP: filters parsed (comma list of states, a number
 * of days, enums) and refused when invalid; an unknown certificate is a 404; the live TLS probe runs
 * on its own route only — never for the list nor the detail.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const inventory = jest.fn(async (_f?: unknown) => [{ id: 'c1' }]);
const certificateDetail = jest.fn(async (cid: string) => (cid === 'c1' ? { id: 'c1', history: [], rateLimit: {} } : null));
const probeFor = jest.fn(async (cid: string) => (cid === 'c1' ? { ok: true, hostname: 'a.example.test', serialNumber: '04AB' } : null));
jest.unstable_mockModule('../src/services/certManager/inventory.js', () => ({ inventory }));
jest.unstable_mockModule('../src/services/certManager/inventoryDetail.js', () => ({ certificateDetail, probeFor }));
jest.unstable_mockModule('../src/services/certManager/certJobs.js', () => ({ certManagerState: async () => ({ state: null, alive: false }), enqueueCertJob: async () => ({}), recentJobs: async () => [] }));
jest.unstable_mockModule('../src/services/certManager/certManagerContainer.js', () => ({ recreateCertManager: async () => ({}), certManagerContainerInfo: async () => ({ image: 'cd/api:1.4.2', imageId: 'sha256:abc', state: 'running', status: 'Up 3 hours' }) }));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {} }));
jest.unstable_mockModule('../src/routes/certMaster.js', () => ({ masterRouter: express.Router() })); // lot UI-2b: its own suite (cert-master-switch)
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const router = (await import('../src/routes/certManager.js')).default;
const app = express(); app.use(express.json()); app.use('/cert-manager', router);

beforeEach(() => { inventory.mockClear(); certificateDetail.mockClear(); probeFor.mockClear(); jest.spyOn(console, 'error').mockImplementation(() => {}); });

describe('lot UI-1 — the inventory routes', () => {
  it('filters and sort reach the service, typed', async () => {
    await request(app).get('/cert-manager/certificates?state=FAILING,EXPIRED&expiringWithinDays=7&cran=HANDOVER&sort=state').expect(200);
    expect(inventory).toHaveBeenCalledWith({ state: ['FAILING', 'EXPIRED'], expiringWithinDays: 7, cran: 'HANDOVER', sort: 'state' });
    await request(app).get('/cert-manager/certificates?cran=BACKEND').expect(400);
    await request(app).get('/cert-manager/certificates').expect(200, [{ id: 'c1' }]);
    expect(inventory).toHaveBeenLastCalledWith({});
  });
  it('lot D1-back: a stale ?owner= from an old client is dropped silently — no 400, no filtering', async () => {
    for (const v of ['CONSUMER', 'CD', 'AGENT', 'ME']) {
      await request(app).get(`/cert-manager/certificates?owner=${v}&cran=MASTER`).expect(200, [{ id: 'c1' }]);
      expect(inventory).toHaveBeenLastCalledWith({ cran: 'MASTER' }); // owner never reaches the service
    }
  });
  it('an invalid filter is a 400 (never silently ignored)', async () => {
    for (const q of ['state=BOGUS', 'expiringWithinDays=-1', 'expiringWithinDays=abc', 'cran=EDGE', 'sort=random']) {
      await request(app).get(`/cert-manager/certificates?${q}`).expect(400);
    }
    expect(inventory).not.toHaveBeenCalled();
  });
  it('the detail: 200 / 404 — and no live probe; the probe only on /live', async () => {
    await request(app).get('/cert-manager/certificates/c1').expect(200);
    await request(app).get('/cert-manager/certificates/nope').expect(404);
    expect((await request(app).get('/cert-manager/').expect(200)).body.container).toEqual({ image: 'cd/api:1.4.2', imageId: 'sha256:abc', state: 'running', status: 'Up 3 hours' }); // part B: for the canvas panel
    expect(probeFor).not.toHaveBeenCalled();
    const live = await request(app).get('/cert-manager/certificates/c1/live').expect(200);
    expect([live.body.serialNumber, probeFor.mock.calls.length]).toEqual(['04AB', 1]);
    await request(app).get('/cert-manager/certificates/nope/live').expect(404);
  });
});
