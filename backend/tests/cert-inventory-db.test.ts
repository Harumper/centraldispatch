/**
 * Lot UI-1 — the certificate inventory against a REAL database (CERTS_DB_URL, throwaway; skipped
 * otherwise): owner (CD / consumer — a former backend agent's identity reads as a consumer since the agent's
 * removal, lot 3), cran derived from the most specific domain (wish + where TLS ends now → handover), state (expired, failing, renewing,
 * expiring, valid), filters and sort; the detail carries the issuance history and the remaining rate
 * limits; nothing exposes a key.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { TEST_CERT_PEM } from './helpers/testCert.js';
import { encrypt } from '../src/utils/encryption.js';
import { describeRealDb } from './helpers/realDb.js';

const dbUrl = process.env.CERTS_DB_URL;
const T = `inv${Date.now()}`;
// Lot C5: a directory of this suite's own — its rows are never part of another suite's served set (the
// certs-master-db flake: a global `servedRows` read this suite's CENTRAL rows); and a REAL encrypted key.
const DIR = `https://acme.invalid/${T}/directory`;
const NOW = new Date();
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

describeRealDb('lot UI-1 — inventory, real database', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  let svc: typeof import('../src/services/certManager/inventory.js');
  let detail: typeof import('../src/services/certManager/inventoryDetail.js');
  const id: Record<string, string> = {};
  const mine = <R extends { names: string[] }>(rows: R[]) => rows.filter((r) => r.names.some((n) => n.includes(T)));
  const cert = (names: string[], over: Record<string, unknown> = {}) => prisma.issuedCertificate.create({ data: {
    names, nameKey: [...names].sort().join(','), directory: DIR, certPem: TEST_CERT_PEM, keyEnc: encrypt('secret-never-sent'), fingerprint: `FP-${names[0]}`,
    notBefore: inDays(-10), notAfter: inDays(80), custody: 'CENTRAL', ...over,
  } });

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../src/config/database.js')).default;
    svc = await import('../src/services/certManager/inventory.js');
    detail = await import('../src/services/certManager/inventoryDetail.js');
    const m = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER' } });
    await prisma.domain.create({ data: { name: `${T}.example.com`, traefikId: m.id } });
    id.dHandover = (await prisma.domain.create({ data: { name: `shop.${T}.example.com`, traefikId: m.id, tlsTermination: 'DISPATCHER', tlsTerminationActive: 'MASTER' } })).id;
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.web.lan` } });
    const agent = await prisma.certConsumer.create({ data: { name: `${T}-agent`, tokenHash: 'x', backendId: backend.id } });
    const other = await prisma.certConsumer.create({ data: { name: `${T}-ci`, tokenHash: 'x' } });
    id.agent = agent.id;
    id.valid = (await cert([`*.${T}.example.com`, `${T}.example.com`])).id;
    id.handover = (await cert([`shop.${T}.example.com`], { notAfter: inDays(20) })).id; // expiring, under a handover
    id.failing = (await cert([`api.${T}.example.com`], { renewFailures: 2, lastError: 'DNS problem', nextAttemptAt: inDays(1), notAfter: inDays(10) })).id;
    id.agentCert = (await cert([`app.${T}.example.com`], { consumerId: agent.id, owner: agent.id, custody: 'ISOLATED', keyEnc: null, notAfter: inDays(60) })).id;
    id.consumerCert = (await cert([`ci.${T}.example.com`], { consumerId: other.id, owner: other.id, custody: 'ISOLATED', keyEnc: null })).id;
    id.expired = (await cert([`old.${T}.example.com`], { notBefore: inDays(-100), notAfter: inDays(-1) })).id;
    id.renewing = (await cert([`www.${T}.example.com`], { notAfter: inDays(70) })).id;
    await prisma.certJob.create({ data: { kind: 'RENEW', payload: { certificateId: id.renewing } } });
    const key = `*.${T}.example.com,${T}.example.com`;
    await prisma.certIssuanceLog.createMany({ data: [
      { nameKey: key, baseDomain: `${T}.example.com`, directory: DIR, ok: false, error: 'rate limited', createdAt: inDays(-2) },
      { nameKey: key, baseDomain: `${T}.example.com`, directory: DIR, ok: true, createdAt: inDays(-1) },
      { nameKey: key, baseDomain: `${T}.example.com`, directory: DIR, ok: true, consumerId: other.id, createdAt: inDays(-1) }, // another owner's history: not this certificate's
    ] });
  }, 120_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certJob.deleteMany({ where: { payload: { path: ['certificateId'], equals: id.renewing } } });
    await prisma.certIssuanceLog.deleteMany({ where: { baseDomain: `${T}.example.com` } });
    await prisma.issuedCertificate.deleteMany({ where: { nameKey: { contains: T } } });
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('owner, cran (wish / now / handover; a former agent identity = a consumer, no BACKEND rung), state — and never a key', async () => {
    const rows = mine(await svc.inventory({}, NOW));
    const by = (cid: string) => rows.find((r) => r.id === cid)!;
    expect(rows).toHaveLength(7);
    expect(by(id.valid)).toMatchObject({ state: 'VALID', owner: { kind: 'CD', consumerId: null }, custody: 'CENTRAL', cran: { kind: 'MASTER', wish: 'MASTER', active: 'MASTER', handover: false, domain: { name: `${T}.example.com` } } });
    expect(by(id.handover)).toMatchObject({ state: 'EXPIRING', cran: { kind: 'MASTER', wish: 'DISPATCHER', active: 'MASTER', handover: true, domain: { id: id.dHandover } } }); // the most specific domain wins
    expect(by(id.failing)).toMatchObject({ state: 'FAILING', renewFailures: 2, lastError: 'DNS problem' });
    expect(by(id.agentCert)).toMatchObject({ owner: { kind: 'CONSUMER', consumerId: id.agent, name: `${T}-agent` }, cran: { kind: 'MASTER', domain: { name: `${T}.example.com` } }, custody: 'ISOLATED' }); // lot 3: no AGENT / BACKEND any more
    expect(by(id.consumerCert).owner.kind).toBe('CONSUMER');
    expect([by(id.expired).state, by(id.renewing).state]).toEqual(['EXPIRED', 'RENEWING']);
    expect(JSON.stringify(rows)).not.toContain('secret-never-sent');
    expect(Object.keys(by(id.valid))).not.toEqual(expect.arrayContaining(['keyEnc', 'certPem']));
  });

  it('filters (state, expiring within, cran, owner) and sort (expiry, state, name)', async () => {
    const ids = async (f: import('../src/services/certManager/inventory.js').InventoryFilters) => mine(await svc.inventory(f, NOW)).map((r) => r.id);
    expect(await ids({ state: ['FAILING', 'EXPIRED'] })).toEqual([id.expired, id.failing]);
    expect(await ids({ expiringWithinDays: 30 })).toEqual([id.expired, id.failing, id.handover]);
    expect(await ids({ cran: 'HANDOVER' })).toEqual([id.handover]);
    expect((await ids({ owner: 'CONSUMER' })).sort()).toEqual([id.agentCert, id.consumerCert].sort());
    expect(await ids({ owner: 'CD' })).not.toContain(id.agentCert);
    expect((await ids({ sort: 'state' })).slice(0, 3)).toEqual([id.expired, id.failing, id.renewing]);
    const names = mine(await svc.inventory({ sort: 'name' }, NOW)).map((r) => r.nameKey);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it('the detail: this certificate\'s history (its owner only) and the remaining rate limits; unknown → null', async () => {
    const d = (await detail.certificateDetail(id.valid, NOW))!;
    expect(d.probeHost).toBe(`${T}.example.com`);
    expect(d.history.map((h) => [h.ok, h.error])).toEqual([[true, null], [false, 'rate limited']]);
    expect(d.rateLimit).toMatchObject({ baseDomain: `${T}.example.com`, domainWeek: { used: 3, limit: 20, left: 17 }, failedHour: { used: 0 }, blocked: null });
    expect(d.rateLimit).not.toHaveProperty('consumerDay'); // lot E4: no per-consumer budget any more
    expect(JSON.stringify(d)).not.toContain('secret-never-sent');
    expect((await detail.certificateDetail(id.agentCert, NOW))!.rateLimit).toMatchObject({ blocked: null }); // a former consumer's row: the normal limits only
    expect(await detail.certificateDetail('00000000-0000-0000-0000-000000000000', NOW)).toBeNull();
  });
});
