/**
 * SÉCU — snapshot certificate PEM: the archive's certPath/keyPath used to be
 * written verbatim (mkdir -p + writeFile as root → arbitrary file write). Now
 * both capture and restore derive the location from the validated domain name
 * inside CERTS_DIR, store the canonical /certs/<domain> path, and ignore the
 * archive's paths. Also proves capture reads /app/certs (it read /certs before,
 * which does not exist in the API container → PEM were never captured).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

const writes: Array<{ path: string; content: string }> = [];
const mkdirs: string[] = [];
const files: Record<string, string> = {};
jest.unstable_mockModule('fs/promises', () => ({
  default: {
    mkdir: async (p: string) => { mkdirs.push(p); },
    writeFile: async (p: string, content: string) => { writes.push({ path: p, content }); },
    readFile: async (p: string) => { if (p in files) return files[p]; throw new Error(`ENOENT ${p}`); },
  },
}));
const created: Array<Record<string, unknown>> = [];
const fakePrisma = {
  domain: { findUnique: async ({ where }: { where: { name: string } }) => (where.name.startsWith('..') || where.name.startsWith('/') ? null : { id: `dom-${where.name}`, name: where.name }) },
  localCertificate: {
    findUnique: async () => null,
    create: async ({ data }: { data: Record<string, unknown> }) => { created.push(data); return { id: 'lc-1', ...data }; },
    findMany: async () => [{ certPath: '/certs/lab.example.test/cert.pem', keyPath: '/certs/lab.example.test/key.pem', expiresAt: new Date('2027-01-01'), generatedAt: new Date('2026-01-01'), domain: { name: 'lab.example.test' } }],
  },
  user: { findMany: async () => [] },
  ovhCredential: { findMany: async () => [] },
  dynHostConfig: { findMany: async () => [] },
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));

process.env.CERTS_DIR = '/app/certs';
const { restoreLocalCertificate } = await import('../src/services/snapshot/recordRestorersFull.js');
const { collectFullExtras } = await import('../src/services/snapshot/snapshotCollectorFull.js');
const { certFilesForDomain } = await import('../src/services/snapshot/certPaths.js');

const ctx = () => ({ options: { dryRun: false, strategy: 'merge' }, counter: { created: 0, skipped: 0, updated: 0 } });
const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';
const KEY = '-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n';

beforeEach(() => { writes.length = 0; mkdirs.length = 0; created.length = 0; for (const k of Object.keys(files)) delete files[k]; });

describe('certFilesForDomain', () => {
  it('derives storage + canonical paths from a valid FQDN', () => {
    expect(certFilesForDomain('lab.example.test')).toEqual({
      certStorage: '/app/certs/lab.example.test/cert.pem', keyStorage: '/app/certs/lab.example.test/key.pem',
      certCanonical: '/certs/lab.example.test/cert.pem', keyCanonical: '/certs/lab.example.test/key.pem',
    });
  });
  it.each(['../evil', '/etc', 'a/b', 'a\\b', '..', '.', 'x..y', 'sp ace', '', 'a_b', null, 42])('rejects %p', (name) => {
    expect(certFilesForDomain(name)).toBeNull();
  });
});

describe('restore — archive paths are never used', () => {
  it('a crafted certPath/keyPath writes ONLY under CERTS_DIR/<domain>, DB row gets the canonical path', async () => {
    const c = ctx();
    await restoreLocalCertificate({
      domainName: 'lab.example.test', certPath: '/root/.ssh/authorized_keys', keyPath: '../../etc/cron.d/evil',
      certPem: 'ssh-rsa AAAA attacker', keyPem: KEY, expiresAt: '2027-01-01T00:00:00Z',
    }, c as never);
    expect(c.counter.created).toBe(1);
    expect(writes.map(w => w.path)).toEqual(['/app/certs/lab.example.test/cert.pem', '/app/certs/lab.example.test/key.pem']);
    expect(writes.every(w => w.path.startsWith('/app/certs/lab.example.test/'))).toBe(true);
    expect(mkdirs.every(d => d.startsWith('/app/certs/'))).toBe(true);
    expect(created[0]).toMatchObject({ domainId: 'dom-lab.example.test', certPath: '/certs/lab.example.test/cert.pem', keyPath: '/certs/lab.example.test/key.pem' });
  });

  it.each(['../evil', '/etc', 'lab/../../etc'])('an exotic domainName %p is refused: nothing written, no row', async (name) => {
    const c = ctx();
    fakePrisma.domain.findUnique = async () => ({ id: 'dom-x', name }); // even if such a domain row existed
    await restoreLocalCertificate({ domainName: name, certPem: PEM, keyPem: KEY, expiresAt: '2027-01-01T00:00:00Z' }, c as never);
    expect(writes).toHaveLength(0);
    expect(mkdirs).toHaveLength(0);
    expect(created).toHaveLength(0);
    expect(c.counter.skipped).toBe(1);
  });

  it('legitimate archive → PEM at /app/certs/<domain>/{cert,key}.pem, deferred when a transaction context is given', async () => {
    fakePrisma.domain.findUnique = async ({ where }: { where: { name: string } }) => ({ id: `dom-${where.name}`, name: where.name });
    const deferred: Array<() => Promise<void>> = [];
    const c = { ...ctx(), deferred };
    await restoreLocalCertificate({ domainName: 'lab.example.test', certPem: PEM, keyPem: KEY, expiresAt: '2027-01-01T00:00:00Z' }, c as never);
    expect(writes).toHaveLength(0);        // not yet: after commit
    for (const run of deferred) await run();
    expect(writes).toEqual([
      { path: '/app/certs/lab.example.test/cert.pem', content: PEM },
      { path: '/app/certs/lab.example.test/key.pem', content: KEY },
    ]);
  });
});

describe('capture — reads the API-side location', () => {
  it('a full snapshot now carries the PEM (read from /app/certs, not /certs) and no archive paths', async () => {
    files['/app/certs/lab.example.test/cert.pem'] = PEM;
    files['/app/certs/lab.example.test/key.pem'] = KEY;
    const extras = await collectFullExtras();
    const cert = extras.localCertificates![0];
    expect(cert).toMatchObject({ domainName: 'lab.example.test', certPem: PEM, keyPem: KEY });
    expect(cert).not.toHaveProperty('certPath');
    expect(cert).not.toHaveProperty('keyPath');
  });
});
