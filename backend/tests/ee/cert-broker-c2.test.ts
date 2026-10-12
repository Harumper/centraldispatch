// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C2-fiab — the cert broker hardened, REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise):
 *  - a known consumer refused (wrong secret, revoked) → still the same 401, but recorded and audited;
 *  - a refusal outside the perimeter → an audit row (it was logged nowhere);
 *  - the same name presented again within the hour = the previous attempt failed → the per-name limit lives (429);
 *  - the same value presented again (an ACME retry) → idempotent, not a 500; another consumer's → 409;
 *  - a consumer's TXT left behind whose DNS credential is gone → purged (it stayed forever);
 *  - a Dispatcher identity whose secret can no longer be decrypted → `unreadable`, then rotated (it lost its env).
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { lockSettings } from '../helpers/settingsLock.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `c2${Date.now()}`;
const KA = (n: number) => `${'t'.repeat(19)}${n}.${'p'.repeat(20)}`;
const provider: string[] = [];
jest.unstable_mockModule('../../src/services/certSocle/dnsTxt.js', () => ({
  zonesOfCredential: async () => [`${T}.example.com`],
  txtOpsFor: () => ({ create: async (_z: string, f: string, v: string) => { provider.push(`create ${f} ${v}`); }, deleteByValue: async (_z: string, f: string) => { provider.push(`delete ${f}`); } }),
}));

(dbUrl ? describe : describe.skip)('cert broker C2 (real database)', () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const creds: Record<string, { username: string; password: string }> = {};
  let credentialId = '';

  let releaseSettings: (() => Promise<void>) | undefined;
  beforeAll(async () => {
    releaseSettings = await lockSettings(dbUrl!); // lot C4: the shared AppSettings row, one suite at a time
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    const svc = await import('../../src/ee/delegation/certBroker/consumerService.js');
    const { encrypt } = await import('../../src/utils/encryption.js');
    credentialId = (await prisma.dnsCredential.create({ data: { name: `${T}-hub`, provider: 'OVH', appKey: encrypt('k'), appSecret: encrypt('s'), consumerKey: encrypt('c'), isActive: true } })).id;
    await prisma.appSettings.upsert({ where: { id: 'default' }, update: { acmeCredentialId: credentialId }, create: { id: 'default', acmeCredentialId: credentialId } });
    const d = (await prisma.domain.create({ data: { name: `${T}.example.com` } })).id;
    creds.A = await svc.createConsumer({ name: `${T}-A`, domainIds: [d] });
    creds.B = await svc.createConsumer({ name: `${T}-B`, domainIds: [d] });
    creds.R = await svc.createConsumer({ name: `${T}-R`, domainIds: [d] });
    await svc.revokeConsumer(creds.R.username);
    app = express(); app.use(express.json());
    app.use('/b', (await import('../../src/ee/delegation/certBroker/brokerRoutes.js')).default);
  }, 180_000);
  afterAll(async () => {
    try {
      if (!prisma) return;
      await prisma.acmeChallengeRecord.deleteMany({ where: { fqdn: { contains: T } } });
      await prisma.auditLog.deleteMany({ where: { resourceName: { startsWith: T } } });
      await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
      await prisma.certIssuanceLog.deleteMany({ where: { nameKey: { contains: T } } });
      await prisma.appSettings.update({ where: { id: 'default' }, data: { acmeCredentialId: null } });
      await prisma.domain.deleteMany({ where: { name: { contains: T } } });
      await prisma.dnsCredential.deleteMany({ where: { name: { startsWith: T } } });
      await prisma.$disconnect();
    } finally { await releaseSettings?.(); } // lot C4: always released (even on an early return or a failed cleanup)
  });
  const as = (who: string, p: string, body: object, pass?: string) => request(app).post(`/b${p}`).auth(creds[who].username, pass ?? creds[who].password).send(body);

  it('a known consumer refused (wrong secret, revoked) → the same 401, recorded on it and audited', async () => {
    expect((await as('A', '/present', { domain: `${T}.example.com`, keyAuth: KA(1) }, 'wrong')).status).toBe(401);
    expect((await as('R', '/present', { domain: `${T}.example.com`, keyAuth: KA(1) })).status).toBe(401);
    const [a, r] = await Promise.all([creds.A, creds.R].map((c) => prisma.certConsumer.findUniqueOrThrow({ where: { id: c.username } })));
    expect([a.lastAuthFailure, r.lastAuthFailure]).toEqual([expect.stringMatching(/wrong secret/), 'revoked identity used']);
    expect(await prisma.auditLog.count({ where: { resourceName: { in: [`${T}-A`, `${T}-R`] }, action: 'LOGIN_FAILED' } })).toBe(2);
  });
  it('outside the perimeter → 403 AND an audit row', async () => {
    expect((await as('A', '/present', { domain: 'elsewhere.example.org', keyAuth: KA(2) })).status).toBe(403);
    expect(await prisma.auditLog.count({ where: { resourceName: `${T}-A`, action: 'ERROR', message: { contains: 'elsewhere.example.org' } } })).toBe(1);
  });
  it('the same value again (an ACME retry) → 200, one row; the same value by another consumer → 409', async () => {
    const body = { domain: `www.${T}.example.com`, keyAuth: KA(3) };
    expect([(await as('A', '/present', body)).status, (await as('A', '/present', body)).status]).toEqual([200, 200]);
    expect(await prisma.acmeChallengeRecord.count({ where: { fqdn: `_acme-challenge.www.${T}.example.com` } })).toBe(1);
    expect((await as('B', '/present', body)).status).toBe(409);
  });
  it('presented again within the hour = the previous attempt failed: after 3 failures the name is refused (429)', async () => {
    const name = `api.${T}.example.com`;
    const statuses: number[] = [];
    for (let i = 10; i < 15; i++) statuses.push((await as('A', '/present', { domain: name, keyAuth: KA(i) })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 429]); // 1 first + 3 retries counted failed → the 5th is refused
    expect(await prisma.certIssuanceLog.count({ where: { nameKey: name, ok: false } })).toBe(3);
  });
  it('a consumer TXT left behind whose credential is gone → purged (forgotten), not stuck forever', async () => {
    await prisma.acmeChallengeRecord.create({ data: { value: `orphan-${T}`, zone: 'z', fqdn: `_acme-challenge.old.${T}.example.com`, credentialId: '00000000-0000-0000-0000-00000000dead', consumerId: creds.A.username, createdAt: new Date(Date.now() - 2 * 3_600_000) } });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await (await import('../../src/ee/delegation/certBroker/brokerBackground.js')).purgeOrphanChallenges();
    warn.mockRestore();
    expect(await prisma.acmeChallengeRecord.count({ where: { value: `orphan-${T}` } })).toBe(0);
  });
  it('a Dispatcher identity whose secret cannot be decrypted → unreadable, then rotated (its env back), never a silent []', async () => {
    const inst = await prisma.traefikInstance.create({ data: { name: `${T}-disp`, containerName: `traefik-${T}`, role: 'DISPATCHER', httpPort: 1, httpsPort: 2 } });
    try {
      const { dispatcherEnv, identityState } = await import('../../src/ee/delegation/certBroker/dispatcherIdentity.js');
      const env1 = await dispatcherEnv(inst, [], 'http://cd-api:3000/x');
      await prisma.certConsumer.update({ where: { instanceId: inst.id }, data: { secretEnc: 'aa:bb:cc:dd' } }); // as after an ENCRYPTION_KEY change
      expect((await identityState(inst.id)).state).toBe('unreadable');
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const env2 = await dispatcherEnv(inst, [], 'http://cd-api:3000/x');
      warn.mockRestore();
      const pw = (e: string[]) => e.find((x) => x.startsWith('HTTPREQ_PASSWORD='));
      expect([!!pw(env2), pw(env2) !== pw(env1), (await identityState(inst.id)).state]).toEqual([true, true, 'ok']);
    } finally { await prisma.traefikInstance.delete({ where: { id: inst.id } }); }
  });
});
