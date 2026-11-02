// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot R2 — a standby host is revoked from Système › HA (POST /api/master-ha/standby/:id/revoke), REAL database
 * (DELEGATION_DB_URL; skipped otherwise): its identity revoked (revokeConsumer, as the cert broker's section did) and its
 * agent channel cut at once; again → 409; an unknown / malformed id → 404; ADMIN only — any other role → 403
 * ADMIN_ONLY, nothing written.
 */
import { it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';

let role = 'ADMIN';
const cuts: string[] = [];
jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, n: () => void) => n(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../../src/ee/agent/agentRegistry.js', () => ({ cut: (id: string) => { cuts.push(id); }, isOnline: () => false, send: () => false }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `r2${Date.now()}`;

describeRealDb('lot R2 — standby revocation from Système › HA (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const id: Record<string, string> = {};
  const revoke = (hostId: string) => supertest(app).post(`/api/master-ha/standby/${hostId}/revoke`);
  const revokedAt = async () => (await prisma.certConsumer.findUniqueOrThrow({ where: { id: id.consumer } })).revokedAt;

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const { haRouter } = await import('../../src/ee/masterHa/haRoutes.js');
    app = express(); app.use(express.json()); app.use('/api/master-ha', haRouter);
    const master = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER' } });
    id.consumer = (await prisma.certConsumer.create({ data: { name: `standby:${T}`, tokenHash: 'x', custody: 'ISOLATED' } })).id;
    id.host = (await prisma.haStandbyHost.create({ data: { name: T, masterId: master.id, consumerId: id.consumer, replicas: 2 } })).id;
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: 'standby:' + T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('any other role → 403 ADMIN_ONLY, nothing written, no channel cut', async () => {
    for (const who of ['OPERATOR', 'VIEWER', 'CLIENT']) {
      role = who;
      const r = await revoke(id.host);
      expect([who, r.status, r.body.code]).toEqual([who, 403, 'ADMIN_ONLY']);
    }
    role = 'ADMIN';
    expect([await revokedAt(), cuts]).toEqual([null, []]);
  });

  it('an admin: revoked, its channel cut; again → 409; unknown or malformed id → 404', async () => {
    const r = await revoke(id.host);
    expect([r.status, r.body]).toEqual([200, { ok: true }]);
    expect(await revokedAt()).not.toBeNull();
    expect(cuts).toEqual([id.consumer]);
    expect([(await revoke(id.host)).status, (await revoke(id.host)).body.code]).toEqual([409, 'ALREADY_REVOKED']);
    expect((await revoke('22222222-2222-4222-8222-222222222222')).status).toBe(404);
    expect((await revoke('not-a-uuid')).status).toBe(404);
    expect(cuts).toHaveLength(1);
  });
});
