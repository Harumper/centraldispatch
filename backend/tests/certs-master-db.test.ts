// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle, lot 2 — against a REAL database (CERTS_DB_URL, throwaway; skipped otherwise):
 * the acme.json import is a dry run by default, stores CENTRAL rows with a decryptable key when
 * applied, and re-importing changes nothing (no re-issuance, no overwrite of a newer row); the
 * files are materialized (key 0600, name carrying the fingerprint) and stale ones pruned; tls.yml
 * exists in files mode only; the switch is refused while a name of the Master's perimeter is
 * uncovered or the issuer is off.
 * Lot C6: no Docker here — the Masters' containers are explicitly GONE (findContainerByName → null, i.e.
 * the TLS source in effect is « absent »). It used to depend on the machine: with a Docker socket (dev)
 * the container was found absent and tls.yml removed; without one (CI) the source was unknown and tls.yml
 * deliberately kept (lot C1: never touched blindly) — the same test, two outcomes.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TEST_CERT_PEM, TEST_CERT_FINGERPRINT } from './helpers/testCert.js';
import { describeRealDb } from './helpers/realDb.js';

jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({
  docker: {}, findContainerByName: async () => null, // the Master containers are gone (« absent »), wherever the suite runs
  TRAEFIK_IMAGE: process.env.TRAEFIK_IMAGE || 'traefik:test', CONFIG_BASE_PATH: process.env.TRAEFIK_CONFIG_PATH || '/app/traefik-instances',
  HOST_CONFIG_PATH: '/tmp/none', HOST_CERTS_PATH: '/tmp/none', LEGACY_FLAT_NETWORK: 'traefik_network',
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, ensureControlNetwork: async () => {}, connectContainerToNetwork: async () => {},
  disconnectContainerFromNetwork: async () => {}, removeNetworkIfExists: async () => {}, listNetworkContainerNames: async () => [],
}));

const dbUrl = process.env.CERTS_DB_URL;
const T = `cm${Date.now()}`;
const KEY = '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n';
const acmeJson = JSON.stringify({ letsencrypt: { Account: { Registration: { uri: 'https://acme-v02.api.letsencrypt.org/acme/acct/1' } }, Certificates: [{ domain: { main: 'a.example.test' }, certificate: Buffer.from(TEST_CERT_PEM).toString('base64'), key: Buffer.from(KEY).toString('base64') }] } });

describeRealDb('lot 2 — real database', dbUrl, () => {
  let prisma: typeof import('../src/config/database.js').default;
  let tmp: string;
  let id: Record<string, string> = {};
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.CERTS_ACME_DIRECTORY = 'production'; // the fixture account is Let's Encrypt production (no network here)
    prisma = (await import('../src/config/database.js')).default;
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'certs-'));
    await fs.writeFile(path.join(tmp, 'acme.json'), acmeJson);
    await prisma.issuedCertificate.deleteMany({ where: { nameKey: '*.a.example.test,a.example.test' } });
    const m = await prisma.traefikInstance.create({ data: { name: `${T}-m`, containerName: `${T}-m`, role: 'MASTER' } });
    id = { m: m.id, d: (await prisma.domain.create({ data: { name: `${T}.example.com`, traefikId: m.id } })).id };
    // its precondition, set under the settings lock (lot C4): it never inherits another suite's mode
    await prisma.appSettings.upsert({ where: { id: 'default' }, create: { id: 'default' }, update: { masterTlsSource: 'TRAEFIK_ACME' } });
  }, 180_000);
  afterAll(async () => { // lot C5: the shared-database lock is released by describeRealDb, after this cleanup
    if (!prisma) return;
    await prisma.domain.deleteMany({ where: { name: { contains: T } } });
    await prisma.traefikInstance.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.issuedCertificate.deleteMany({ where: { nameKey: '*.a.example.test,a.example.test' } });
    await prisma.appSettings.update({ where: { id: 'default' }, data: { masterTlsSource: 'TRAEFIK_ACME' } });
    await prisma.$disconnect();
    delete process.env.CERTS_ACME_DIRECTORY; delete process.env.EXP02_WILDCARD_ISSUER;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('import: dry run writes nothing; --apply stores CENTRAL with a decryptable key; re-import changes nothing', async () => {
    const { importAcmeFiles } = await import('../src/services/certSocle/master/acmeImport.js');
    const { centralKey } = await import('../src/services/certSocle/certStore.js');
    const file = path.join(tmp, 'acme.json');
    const dry = await importAcmeFiles([file], { now: new Date('2026-03-15T00:00:00Z') });
    expect([dry.applied, dry.imported.length, dry.inRenewalWindow, await prisma.issuedCertificate.count({ where: { nameKey: '*.a.example.test,a.example.test' } })]).toEqual([false, 1, ['*.a.example.test,a.example.test'], 0]);
    await importAcmeFiles([file], { apply: true, now: new Date('2026-03-15T00:00:00Z') });
    const row = await prisma.issuedCertificate.findFirstOrThrow({ where: { nameKey: '*.a.example.test,a.example.test' } });
    expect([row.custody, row.fingerprint, centralKey(row)]).toEqual(['CENTRAL', TEST_CERT_FINGERPRINT, KEY]);
    const again = await importAcmeFiles([file], { apply: true, now: new Date('2026-03-15T00:00:00Z') });
    expect([again.imported.length, again.skipped[0]?.reason]).toEqual([0, 'a newer or identical certificate is already stored']);
    expect((await prisma.issuedCertificate.findUniqueOrThrow({ where: { id: row.id } })).updatedAt).toEqual(row.updatedAt);
  });

  it('files: one .crt/.key per served certificate (key 0600, name = fingerprint), stale ones pruned only when asked', async () => {
    const { materializeCertFiles } = await import('../src/services/certSocle/master/certFiles.js');
    const dir = path.join(tmp, 'cd');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'old-000000000000.crt'), 'stale');
    const { served, prune } = await materializeCertFiles(dir, new Date('2026-03-15T00:00:00Z')); // the fixture is valid until 2026-04-01
    const base = `a.example.test-${TEST_CERT_FINGERPRINT.slice(0, 12)}`;
    expect(served).toEqual([{ names: ['*.a.example.test', 'a.example.test'], certFile: `/certs/cd/${base}.crt`, keyFile: `/certs/cd/${base}.key` }]);
    expect(((await fs.stat(path.join(dir, `${base}.key`))).mode & 0o777).toString(8)).toBe('600');
    expect((await materializeCertFiles(path.join(tmp, 'later'), new Date('2026-05-01T00:00:00Z'))).served).toEqual([]); // expired: never served
    expect(await fs.readdir(dir)).toContain('old-000000000000.crt');
    await prune();
    expect(await fs.readdir(dir)).not.toContain('old-000000000000.crt');
  });

  it('tls.yml (and the key copies) exist in files mode only', async () => {
    const { syncMasterTlsFile } = await import('../src/services/certSocle/master/masterTls.js');
    const dyn = path.join(tmp, 'dynamic');
    await fs.mkdir(dyn, { recursive: true });
    process.env.CERTS_DIR = tmp;
    await syncMasterTlsFile(dyn, { masterTlsSource: 'CD_FILES', acmeDelegationZone: null });
    expect(await fs.readFile(path.join(dyn, 'tls.yml'), 'utf8')).toMatch(/^tls:/);
    await fs.writeFile(path.join(tmp, 'cd', 'left-over.key'), 'k');
    await syncMasterTlsFile(dyn, { masterTlsSource: 'TRAEFIK_ACME' });
    await expect(fs.stat(path.join(dyn, 'tls.yml'))).rejects.toThrow();
    expect((await fs.readdir(path.join(tmp, 'cd'))).filter((f) => /\.(crt|key)$/.test(f))).toEqual([]); // no key copy lingers
  });

  it('the switch is refused while the issuer is off or a name of the Master\'s perimeter is uncovered', async () => {
    const { main } = await import('../src/cli/certsMaster.js');
    const { masterFilesPreflight } = await import('../src/services/certSocle/master/preflight.js');
    delete process.env.EXP02_WILDCARD_ISSUER;
    expect((await masterFilesPreflight()).issuerOn).toBe(false);
    process.env.EXP02_WILDCARD_ISSUER = '1';
    const p = await masterFilesPreflight();
    expect([p.ok, p.uncovered]).toEqual([false, expect.arrayContaining([`${T}.example.com`, `*.${T}.example.com`])]);
    expect(await main(['enable'])).toBe(2);
    expect((await prisma.appSettings.findUniqueOrThrow({ where: { id: 'default' } })).masterTlsSource).toBe('TRAEFIK_ACME');
  });
});
