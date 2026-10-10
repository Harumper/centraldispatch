// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot 5 — a Dispatcher's broker identity, REAL database (DELEGATION_DB_URL, throwaway; skipped
 * otherwise): created on its first config build with an ENCRYPTED secret (never in clear in the
 * row), its perimeter = exactly the Dispatcher's broker domains (re-synced), reused across builds,
 * authenticating on the broker for those domains only (another domain → 403, nothing written); an
 * admin cannot widen it (MANAGED); revoked → no env; a rotation keeps the injected secret in step.
 * Also: the planner never plans an ISOLATED Dispatcher-terminated domain (its key is born on the
 * Dispatcher), plans a CENTRAL one even outside files mode; the termination validation.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `cbd${Date.now()}`;
const KA = `${'t'.repeat(20)}1.${'p'.repeat(20)}`;

(dbUrl ? describe : describe.skip)('cert broker — Dispatcher identity (real database)', () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let ident: typeof import('../../src/ee/delegation/certBroker/dispatcherIdentity.js');
  let svc: typeof import('../../src/ee/delegation/certBroker/consumerService.js');
  let app: express.Express;
  const written: string[] = [];
  const ids: Record<string, string> = {};
  const env: Record<string, string> = {};
  const parse = (lines: string[]) => Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    prisma = (await import('../../src/config/database.js')).default;
    ident = await import('../../src/ee/delegation/certBroker/dispatcherIdentity.js');
    svc = await import('../../src/ee/delegation/certBroker/consumerService.js');
    (await import('../../src/ee/delegation/certBroker/brokerService.js')).setBrokerTxtFactory(async () => ({
      locate: async (id) => ({ record: `_acme-challenge.${id}`, fqdn: `_acme-challenge.${id}`, zone: 'z', credentialId: 'c', via: 'hub' as const }),
      present: async (t) => { written.push(t.fqdn); },
      withdraw: async () => 0,
    }));
    const master = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER', httpPort: 1, httpsPort: 2 } });
    const disp = await prisma.traefikInstance.create({ data: { name: `${T}-d`, containerName: `${T}-d`, role: 'DISPATCHER', parentId: master.id, httpPort: 3, httpsPort: 4 } });
    const waf = await prisma.traefikInstance.create({ data: { name: `${T}-w`, containerName: `${T}-w`, role: 'DISPATCHER', parentId: master.id, httpPort: 5, httpsPort: 6, wafEnabled: true } });
    Object.assign(ids, { master: master.id, disp: disp.id, waf: waf.id });
    const dom = async (name: string, data: Record<string, unknown>) => (await prisma.domain.create({ data: { name, ...data } })).id;
    ids.iso = await dom(`${T}-iso.example.com`, { traefikId: disp.id, tlsTermination: 'DISPATCHER' });
    ids.cen = await dom(`${T}-cen.example.com`, { traefikId: disp.id, tlsTermination: 'DISPATCHER', dispatcherCustody: 'CENTRAL' });
    ids.other = await dom(`${T}-other.example.com`, { traefikId: disp.id });
    app = express(); app.use(express.json());
    app.use('/b', (await import('../../src/ee/delegation/certBroker/brokerRoutes.js')).default);
  }, 30_000);
  afterAll(async () => {
    if (!prisma) return;
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T }, role: 'DISPATCHER' } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.certIssuanceLog.deleteMany({ where: { directory: 'cert-broker' } });
    await prisma.$disconnect();
  });

  it('first build: an identity named after the Dispatcher, secret stored encrypted, perimeter = its broker domains', async () => {
    Object.assign(env, parse(await ident.dispatcherEnv({ id: ids.disp, containerName: `${T}-d` }, [ids.iso], 'http://cd-api:3000/api/delegation/cert-broker')));
    expect(env).toMatchObject({ HTTPREQ_ENDPOINT: 'http://cd-api:3000/api/delegation/cert-broker', HTTPREQ_MODE: 'RAW' });
    const row = await prisma.certConsumer.findUniqueOrThrow({ where: { instanceId: ids.disp }, include: { domains: true } });
    expect(row).toMatchObject({ id: env.HTTPREQ_USERNAME, name: `dispatcher:${T}-d`, custody: 'ISOLATED' });
    expect(row.secretEnc).toBeTruthy();
    expect(row.secretEnc).not.toContain(env.HTTPREQ_PASSWORD);
    expect(row.domains.map((d) => d.domainId)).toEqual([ids.iso]);
  });
  it('a rebuild reuses the same identity and secret (no drift, no new container env)', async () => {
    const again = parse(await ident.dispatcherEnv({ id: ids.disp, containerName: `${T}-d` }, [ids.iso], 'http://cd-api:3000/api/delegation/cert-broker'));
    expect(again).toEqual(env);
    expect(await prisma.certConsumer.count({ where: { instanceId: ids.disp } })).toBe(1);
  });
  it('the identity authenticates on the broker for ITS domain only — another domain of the same Dispatcher → 403, nothing written', async () => {
    const as = (domain: string) => request(app).post('/b/present').auth(env.HTTPREQ_USERNAME, env.HTTPREQ_PASSWORD).send({ domain, token: 'x', keyAuth: KA });
    expect((await as(`www.${T}-iso.example.com`)).status).toBe(200);
    expect((await as(`${T}-other.example.com`)).status).toBe(403);
    expect((await as(`${T}-cen.example.com`)).status).toBe(403);
    expect(written).toEqual([`_acme-challenge.www.${T}-iso.example.com`]);
  });
  it('an admin cannot widen a Dispatcher identity (MANAGED); a rotation keeps the injected secret in step', async () => {
    await expect(svc.setDomains(env.HTTPREQ_USERNAME, [ids.other])).rejects.toMatchObject({ code: 'MANAGED' });
    const rotated = await svc.rotateSecret(env.HTTPREQ_USERNAME);
    const next = parse(await ident.dispatcherEnv({ id: ids.disp, containerName: `${T}-d` }, [ids.iso], 'http://x'));
    expect(next.HTTPREQ_PASSWORD).toBe(rotated.password);
    expect(await svc.authenticate(next.HTTPREQ_USERNAME, next.HTTPREQ_PASSWORD)).not.toBeNull();
  });
  it('revoked → no env at all (fail closed)', async () => {
    await svc.revokeConsumer(env.HTTPREQ_USERNAME);
    expect(await ident.dispatcherEnv({ id: ids.disp, containerName: `${T}-d` }, [ids.iso], 'http://x')).toEqual([]);
  });

  it('planner: never an ISOLATED Dispatcher-terminated domain; a CENTRAL one in both modes', async () => {
    const { masterPerimeterPlan } = await import('../../src/services/certSocle/certPlanner.js');
    const names = (plan: Array<{ names: string[] }>) => plan.flatMap((p) => p.names).filter((n) => n.includes(T));
    const files = names(await masterPerimeterPlan(true));
    expect(files).toContain(`${T}-cen.example.com`);
    expect(files).toContain(`${T}-other.example.com`); // Master-terminated: CD's in files mode
    expect(files.some((n) => n.includes('-iso.'))).toBe(false);
    expect(names(await masterPerimeterPlan(false)).sort()).toEqual([`*.${T}-cen.example.com`, `${T}-cen.example.com`]);
  });
  it('validation: Dispatcher behind a Master only, never behind a WAF, never without a certificate, CENTRAL needs the socle', async () => {
    const { validateTermination } = await import('../../src/services/traefik/dispatcherTls/validateTermination.js');
    const base = { tlsTermination: 'DISPATCHER', dispatcherCustody: 'ISOLATED', certificateType: 'LETSENCRYPT', certMode: 'DNS_WILDCARD' };
    expect((await validateTermination({ ...base, traefikId: ids.master })).ok).toBe(false);
    expect((await validateTermination({ ...base, traefikId: ids.waf })).ok).toBe(false);
    expect((await validateTermination({ ...base, traefikId: ids.disp, certificateType: 'NONE' })).ok).toBe(false);
    const flag = process.env.EXP02_WILDCARD_ISSUER; delete process.env.EXP02_WILDCARD_ISSUER;
    expect((await validateTermination({ ...base, traefikId: ids.disp, dispatcherCustody: 'CENTRAL' })).ok).toBe(false);
    process.env.EXP02_WILDCARD_ISSUER = '1';
    expect((await validateTermination({ ...base, traefikId: ids.disp, dispatcherCustody: 'CENTRAL' })).ok).toBe(true);
    if (flag === undefined) delete process.env.EXP02_WILDCARD_ISSUER; else process.env.EXP02_WILDCARD_ISSUER = flag;
    expect((await validateTermination({ ...base, traefikId: ids.disp })).ok).toBe(true);
    expect((await validateTermination({ ...base, tlsTermination: 'MASTER', traefikId: null })).ok).toBe(true);
  });
});
