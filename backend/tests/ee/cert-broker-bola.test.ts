// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — BOLA matrix, REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise),
 * the TXT writes recorded by a fake: consumer A presents for ITS domains only (another consumer's
 * domain, an unrelated one → 403, nothing written); a cleanup withdraws only the caller's value;
 * unknown / wrong-secret / revoked credentials are the same 401; the per-consumer rate limit answers
 * 429; an ISOLATED consumer's report stores the public certificate only (no key, ever), refused when
 * it carries a key or a name outside its perimeter; a CENTRAL row keeps its key encrypted.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_CERT_PEM, TEST_CERT_LONG_PEM } from '../helpers/testCert.js';
import { testRoot, testLeaf } from '../helpers/testChain.js';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `cb${Date.now()}`;
const KA = (n: number) => `${'t'.repeat(20)}${n}.${'p'.repeat(20)}`;

describeRealDb('cert broker — BOLA (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let app: express.Express;
  const written: Array<{ fqdn: string; value: string; consumer: string }> = [];
  const creds: Record<string, { username: string; password: string }> = {};
  let svc: typeof import('../../src/ee/delegation/certBroker/consumerService.js') & typeof import('../../src/ee/machineIdentity/identityService.js'); // lot R1: the shared part moved

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    svc = { ...(await import('../../src/ee/delegation/certBroker/consumerService.js')), ...(await import('../../src/ee/machineIdentity/identityService.js')) };
    (await import('../../src/ee/delegation/certBroker/brokerService.js')).setBrokerTxtFactory(async () => ({
      locate: async (id) => ({ record: `_acme-challenge.${id.replace(/^\*\./, '')}`, fqdn: `_acme-challenge.${id.replace(/^\*\./, '')}`, zone: 'z', credentialId: 'c', via: 'hub' as const }),
      present: async (t, value, consumer) => { written.push({ fqdn: t.fqdn, value, consumer }); },
      withdraw: async (value, consumer) => { const before = written.length; for (let i = written.length - 1; i >= 0; i--) if (written[i].value === value && written[i].consumer === consumer) written.splice(i, 1); return before - written.length; },
    }));
    const dom = async (name: string) => (await prisma.domain.create({ data: { name } })).id;
    const dA = await dom(`${T}-a.example.com`); const dB = await dom(`${T}-b.example.com`); const dC = await dom('a.example.test');
    creds.A = await svc.createConsumer({ name: `${T}-A`, domainIds: [dA] });
    creds.B = await svc.createConsumer({ name: `${T}-B`, domainIds: [dB] });
    creds.C = await svc.createConsumer({ name: `${T}-C`, domainIds: [dC] });
    creds.R = await svc.createConsumer({ name: `${T}-R`, domainIds: [dA] });
    await svc.revokeConsumer(creds.R.username);
    app = express(); app.use(express.json());
    app.use('/b', (await import('../../src/ee/delegation/certBroker/brokerRoutes.js')).default);
  }, 30_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.issuedCertificate.deleteMany({ where: { directory: { startsWith: 'consumer:' } } });
    await prisma.certIssuanceLog.deleteMany({ where: { directory: 'cert-broker' } });
    await prisma.domain.deleteMany({ where: { OR: [{ name: { startsWith: T } }, { name: 'a.example.test' }] } });
    await prisma.$disconnect();
  });

  const as = (who: string, p: string, body: object) => request(app).post(`/b${p}`).auth(creds[who].username, creds[who].password).send(body);

  it('present: its own domain (apex, sub, wildcard) → 200, written as ITS challenge', async () => {
    for (const domain of [`${T}-a.example.com`, `api.${T}-a.example.com`, `*.${T}-a.example.com`]) expect((await as('A', '/present', { domain, token: 'x', keyAuth: KA(1) })).status).toBe(200);
    expect(written.every((w) => w.consumer === creds.A.username)).toBe(true);
  });
  it('another consumer\'s domain, an unrelated one, a lookalike → 403 and NOTHING written', async () => {
    const before = written.length;
    for (const domain of [`${T}-b.example.com`, 'example.com', `evil${T}-a.example.com`]) {
      const r = await as('A', '/present', { domain, keyAuth: KA(2) });
      expect([domain, r.status]).toEqual([domain, 403]);
    }
    expect(written.length).toBe(before);
  });
  it('lot C2: a sub-domain that is ANOTHER CD domain (nested) → 403 for the parent\'s consumer, nothing written; its wildcard too', async () => {
    const nested = await prisma.domain.create({ data: { name: `shop.${T}-a.example.com` } });
    try {
      const before = written.length;
      for (const domain of [`shop.${T}-a.example.com`, `x.shop.${T}-a.example.com`, `*.${T}-a.example.com`]) expect([domain, (await as('A', '/present', { domain, keyAuth: KA(4) })).status]).toEqual([domain, 403]);
      expect(written.length).toBe(before);
      expect((await as('A', '/present', { domain: `www.${T}-a.example.com`, keyAuth: KA(4) })).status).toBe(200); // its own sub-domains still work
      await as('A', '/cleanup', { domain: `www.${T}-a.example.com`, keyAuth: KA(4) });
    } finally { await prisma.domain.delete({ where: { id: nested.id } }); }
  });
  it('cleanup withdraws only the caller\'s value: B cannot remove A\'s TXT, even with the same key authorization', async () => {
    await as('B', '/present', { domain: `${T}-b.example.com`, keyAuth: KA(3) });
    expect((await as('B', '/cleanup', { domain: `${T}-b.example.com`, keyAuth: KA(1) })).body.removed).toBe(0); // A's value, B's call
    expect(written.filter((w) => w.consumer === creds.A.username)).toHaveLength(3);
    expect((await as('A', '/cleanup', { domain: `${T}-a.example.com`, keyAuth: KA(1) })).body.removed).toBe(3);
    expect((await as('A', '/cleanup', { domain: `${T}-b.example.com`, keyAuth: KA(3) })).status).toBe(403); // outside its perimeter
  });
  it('unknown consumer, wrong secret, revoked consumer, no credentials → the same 401', async () => {
    const bodies = await Promise.all([
      request(app).post('/b/present').auth('5f0c2b1e-8a4d-4c1b-9e7f-2a6d3c8b9e01', 'x').send({}),
      request(app).post('/b/present').auth(creds.A.username, `${creds.A.password}x`).send({}),
      request(app).post('/b/present').auth(creds.R.username, creds.R.password).send({ domain: `${T}-a.example.com`, keyAuth: KA(4) }),
      request(app).post('/b/present').send({}),
    ]);
    expect(bodies.map((r) => [r.status, r.body.error])).toEqual(Array(4).fill([401, 'Unauthorized']));
  });
  it('malformed key authorization / domain → 400; rate limit per consumer → 429', async () => {
    expect((await as('A', '/present', { domain: `${T}-a.example.com`, keyAuth: 'short' })).status).toBe(400);
    expect((await as('A', '/present', { domain: 'not a domain', keyAuth: KA(5) })).status).toBe(400);
    await prisma.certIssuanceLog.createMany({ data: Array.from({ length: 20 }, () => ({ nameKey: 'x', baseDomain: 'x', directory: 'cert-broker', consumerId: creds.B.username, ok: true })) });
    const r = await as('B', '/present', { domain: `${T}-b.example.com`, keyAuth: KA(6) });
    expect([r.status, r.body.error]).toEqual([429, expect.stringMatching(/consumer: \d+ attempts in 24 h/)]);
  });
  it('ISOLATED report: the public certificate only (no key stored); a key or a name outside the perimeter → refused', async () => {
    // lot C2: the chain must lead to a trusted CA — the test's root stands for the ACME CA (CERTS_ACME_CA_FILE)
    const root = await testRoot();
    const caFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'c2-ca-')), 'ca.pem');
    fs.writeFileSync(caFile, root.pem);
    process.env.CERTS_ACME_CA_FILE = caFile;
    const issued = (await testLeaf(root, ['a.example.test', '*.a.example.test'])).chainPem;
    const ok = await as('C', '/certificate', { certificate: issued });
    expect([ok.status, ok.body.custody]).toEqual([201, 'ISOLATED']);
    const row = await prisma.issuedCertificate.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect([row.keyEnc, row.consumerId, row.directory]).toEqual([null, creds.C.username, `consumer:${creds.C.username}`]);
    expect((await as('C', '/certificate', { certificate: TEST_CERT_PEM })).status).toBe(400); // expired
    expect((await as('C', '/certificate', { certificate: TEST_CERT_LONG_PEM })).status).toBe(400); // lot C2: self-signed
    expect((await as('C', '/certificate', { certificate: `${issued}-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n` })).status).toBe(400);
    expect((await as('A', '/certificate', { certificate: issued })).status).toBe(403); // a.example.test is not A's
    delete process.env.CERTS_ACME_CA_FILE;
  });
  it('a CENTRAL consumer\'s certificate keeps its key encrypted (AES-256-GCM) and decryptable', async () => {
    const { saveIssued, centralKey } = await import('../../src/services/certSocle/certStore.js');
    const row = await saveIssued({ names: ['a.example.test', '*.a.example.test'], directory: `consumer:${creds.C.username}:central`, challenge: 'DNS01', custody: 'CENTRAL', certificate: TEST_CERT_PEM, privateKey: 'PEM-KEY', consumerId: creds.C.username });
    expect([row.keyEnc?.includes('PEM-KEY'), centralKey(row)]).toEqual([false, 'PEM-KEY']);
  });
});
