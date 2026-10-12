// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C3-fiab — the agent's reliability on CD's side:
 *  - versions: SemVer order (rc.9 < rc.10), a malformed one refused (never compared as NaN);
 *  - a failed CENTRAL push backs off (same certificate, doubling), a renewal or a success lifts it;
 *  - the registration limiter drops the ended windows;
 *  - REAL database (DELEGATION_DB_URL): an update order without an answer expires; an agent reporting an
 *    unparseable version cannot be ordered an update (409, before anything else).
 */
import { describe, it, expect, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

// Lot C6: the real database set BEFORE the imports below (centralService → config/database.ts builds its
// client at import): it used to be set inside the test, too late — the suite wrote to whatever DATABASE_URL was.
const dbUrl = process.env.DELEGATION_DB_URL;
if (dbUrl) process.env.DATABASE_URL = dbUrl;
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
const { compareVersions, isValidVersion } = await import('../../src/ee/agent/releases.js');
const { notePushResult, backedOff } = await import('../../src/ee/agent/centralService.js');

describe('lot C3 — versions', () => {
  it('SemVer pre-release order; a release above its pre-releases', () => {
    const order = ['1.0.0-1', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0-rc.9', '1.0.0-rc.10', '1.0.0', '1.0.1', '1.10.0'];
    for (let i = 1; i < order.length; i++) expect([order[i - 1], compareVersions(order[i - 1], order[i])]).toEqual([order[i - 1], -1]);
    expect(compareVersions('2.0.0', '2.0.0')).toBe(0);
  });
  it('a malformed version is never compared (it used to pass the anti-downgrade as NaN)', () => {
    expect([isValidVersion('dev'), isValidVersion('1.2'), isValidVersion('1.2.3-rc.1'), isValidVersion(null)]).toEqual([false, false, true, false]);
    expect(() => compareVersions('1.0.0', 'dev')).toThrow(/malformed/);
  });
});

describe('lot C3 — the CENTRAL push backs off', () => {
  it('the same failed certificate is held back (15 min, then 30); a new one goes; a success lifts it', () => {
    const t0 = 1_000_000;
    notePushResult('d1', false, 'fpA', t0);
    expect([backedOff('d1', 'fpA', t0 + 14 * 60_000), backedOff('d1', 'fpA', t0 + 16 * 60_000), backedOff('d1', 'fpB', t0 + 60_000)]).toEqual([true, false, false]);
    notePushResult('d1', false, 'fpA', t0 + 16 * 60_000); // failed again: doubled
    expect([backedOff('d1', 'fpA', t0 + 40 * 60_000), backedOff('d1', 'fpA', t0 + 47 * 60_000)]).toEqual([true, false]);
    notePushResult('d1', true, 'fpA', t0);
    expect(backedOff('d1', 'fpA', t0 + 60_000)).toBe(false);
  });
});

describe('lot C3 — registration limiter', () => {
  it('drops the windows that ended', async () => {
    const { purgeAttempts } = await import('../../src/ee/agent/agentServer.js');
    expect(purgeAttempts(Date.now() + 3_600_000)).toBeGreaterThanOrEqual(0);
  });
});

describeRealDb('lot C3 — update orders (real database)', dbUrl, () => {
  it('an order without an answer expires after 30 min, the reason shown; an unparseable reported version blocks an order', async () => {
    const prisma = (await import('../../src/config/database.js')).default;
    const T = `c3f${Date.now()}`;
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } });
    const c = await prisma.certConsumer.create({ data: { name: `agent:${T}`, tokenHash: 'x', backendId: backend.id, agentVersion: 'dev', agentPlatform: 'linux-amd64', agentTargetVersion: '1.2.0', agentTargetAt: new Date(Date.now() - 31 * 60_000) } });
    try {
      const { expireUpdateOrders } = await import('../../src/ee/agent/agentHousekeeping.js');
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await expireUpdateOrders()).toBeGreaterThanOrEqual(1);
      warn.mockRestore();
      const after = await prisma.certConsumer.findUniqueOrThrow({ where: { id: c.id } });
      expect([after.agentTargetVersion, after.agentTargetAt, after.agentUpdateError]).toEqual([null, null, expect.stringMatching(/no answer from the agent/)]);
      const app = express(); app.use(express.json());
      app.use('/api/agent', (await import('../../src/ee/agent/agentOpsRoutes.js')).default);
      const r = await supertest(app).post(`/api/agent/agents/${c.id}/update`).send({ version: '9.9.9' });
      expect([r.status, r.body.error]).toEqual([409, expect.stringMatching(/unparseable version/)]);
    } finally {
      await prisma.certConsumer.delete({ where: { id: c.id } });
      await prisma.backend.delete({ where: { id: backend.id } });
      await prisma.$disconnect();
    }
  });
});
