/**
 * Lot S2 — a COMPLETE instance survives snapshot → restore on a fresh DB:
 * every functional field (WAF mode/level/port/exclusions, custom config,
 * external networks, auto-update, position), its 12-field entry points (nested
 * create, counted in stats), and the domain's DNS records. Legacy snapshots
 * fall back to defaults; `replace` is no longer accepted; an exotic domain name
 * is refused by restoreDomain. In-memory Prisma fake with a rollback-capable
 * $transaction, like snapshot-fresh-db-restore.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = Record<string, unknown>;
const store: Record<string, Row[]> = {};
const TABLES = ['traefikInstance', 'entryPoint', 'domain', 'ovhCredential', 'service', 'backend', 'route', 'dnsRecord', 'user', 'middlewarePreset', 'localCertificate', 'dynHostConfig'];
let seq = 0;
const NOW = new Date('2026-09-01T00:00:00Z');
const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => !['backends', 'AND', 'OR'].includes(k) && row[k] === v);
const model = (table: string) => ({
  findMany: async () => store[table],
  count: async () => store[table].length,
  findFirst: async ({ where }: { where: Row }) => store[table].find(r => matches(r, where)) ?? null,
  findUnique: async ({ where }: { where: Row }) => store[table].find(r => matches(r, where)) ?? null,
  create: async ({ data }: { data: Row }) => {
    const { backends, entryPoints, ...rest } = data as Row & { backends?: { create: Row[] }; entryPoints?: { create: Row[] } };
    const row: Row = { id: `${table}-${++seq}`, ...rest };
    store[table].push(row);
    if (entryPoints) for (const ep of entryPoints.create) store.entryPoint.push({ id: `ep-${++seq}`, traefikId: row.id, ...ep });
    if (backends) row.backends = backends.create;
    return row;
  },
  update: async ({ where, data }: { where: Row; data: Row }) => { const r = store[table].find(x => matches(x, where))!; Object.assign(r, data); return r; },
});
const fakePrisma: Record<string, unknown> = Object.fromEntries(TABLES.map(t => [t, model(t)]));
fakePrisma.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
  const backup = JSON.parse(JSON.stringify(store));
  try { return await fn(fakePrisma); } catch (e) { for (const t of TABLES) store[t] = backup[t]; throw e; }
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));

const { restoreSnapshot } = await import('../src/services/snapshot/snapshotRestorer.js');
const { collectSnapshot } = await import('../src/services/snapshot/snapshotCollector.js');
const { RestoreSnapshotSchema } = await import('../src/schemas/snapshot.js');

const INSTANCE = {
  id: 'old-i', name: 'corp-demo', description: 'Lab dispatcher', role: 'DISPATCHER', status: 'RUNNING', autoUpdate: true,
  containerName: 'traefik-corp-demo', httpPort: 8080, httpsPort: 8443, dashboardPort: 9000, metricsPort: 8082,
  positionX: 640, positionY: 220, configDirty: true, lastConfigAppliedAt: NOW,
  dockerEnabled: true, dockerNetwork: 'traefik_network', dockerExposedByDefault: true,
  wafEnabled: true, wafContainerName: 'waf-corp-demo', wafMode: 'DETECT', wafLevel: 'HIGH', wafPort: 8090,
  wafExclusions: [{ path: '/api/upload', ruleIds: ['942100'], description: 'Upload', target: 'ARGS:payload' }],
  customConfig: 'http:\n  middlewares:\n    x:\n      headers: {}\n', externalNetworks: ['cd-ext-lan', 'cd-ext-dmz'],
  parentId: null, parent: null, config: null, createdAt: NOW, updatedAt: NOW,
  entryPoints: [
    { id: 'e1', traefikId: 'old-i', name: 'web', port: 80, transport: 'TCP', routingMode: 'HTTP', tlsEnabled: false, certResolver: null, proxyProtocol: false, forwardedHeaders: true, readTimeoutSec: 600, writeTimeoutSec: 0, idleTimeoutSec: 180, description: null, createdAt: NOW, updatedAt: NOW },
    { id: 'e2', traefikId: 'old-i', name: 'websecure', port: 443, transport: 'TCP', routingMode: 'HTTPS', tlsEnabled: true, certResolver: 'letsencrypt', proxyProtocol: true, forwardedHeaders: false, readTimeoutSec: 900, writeTimeoutSec: 30, idleTimeoutSec: 60, description: 'TLS edge', createdAt: NOW, updatedAt: NOW },
    { id: 'e3', traefikId: 'old-i', name: 'ssh', port: 2222, transport: 'TCP', routingMode: 'TCP_PASSTHROUGH', tlsEnabled: false, certResolver: null, proxyProtocol: false, forwardedHeaders: true, readTimeoutSec: 0, writeTimeoutSec: 0, idleTimeoutSec: 0, description: 'sni passthrough', createdAt: NOW, updatedAt: NOW },
  ],
};
const DOMAIN = { id: 'old-d', name: 'lab.example.test', description: null, provider: 'OVH', syncStatus: 'OK', traefikId: 'old-i', traefik: { name: 'corp-demo' }, positionX: 0, positionY: 0, autoSync: false, lastSyncAt: null, syncError: null, forceHttps: true, wwwRedirect: 'NONE', certificateType: 'LETSENCRYPT', wildcardSans: [], ovhCredentialId: null, ovhCredential: null, createdAt: NOW, updatedAt: NOW };
const RECORDS = [
  { id: 'r1', domainId: 'old-d', domain: { name: 'lab.example.test' }, subdomain: 'pve', type: 'A', value: '203.0.113.10', ttl: 300, priority: null, ovhRecordId: '999', status: 'SYNCED', traefikEnabled: true, createdAt: NOW, updatedAt: NOW },
  { id: 'r2', domainId: 'old-d', domain: { name: 'lab.example.test' }, subdomain: '@', type: 'MX', value: 'mail.example.test.', ttl: 3600, priority: 10, ovhRecordId: null, status: 'LOCAL_ONLY', traefikEnabled: false, createdAt: NOW, updatedAt: NOW },
];
const pick = (o: Row, keys: string[]) => Object.fromEntries(keys.map(k => [k, o[k]]));
const byName = (t: string, name: string) => store[t].find(r => r.name === name)!;

beforeEach(() => { for (const t of TABLES) store[t] = []; seq = 0; });

async function captureFromSourceDb() {
  // Source database A holds the complete instance/domain/records; capture, then wipe (fresh DB B).
  store.traefikInstance = [INSTANCE as unknown as Row]; store.domain = [DOMAIN as unknown as Row]; store.dnsRecord = RECORDS as unknown as Row[];
  const { payload, stats } = await collectSnapshot('config');
  const fromDisk = JSON.parse(JSON.stringify(payload));
  for (const t of TABLES) store[t] = [];
  return { payload: fromDisk, stats };
}

describe('complete instance round-trip on a fresh database', () => {
  it('restores every functional instance field, its entry points and the DNS records', async () => {
    const { payload, stats: manifest } = await captureFromSourceDb();
    expect(manifest.entryPoints).toBe(3);
    expect(manifest.dnsRecords).toBe(2);
    expect(payload.instances[0]).not.toHaveProperty('status');
    expect(payload.instances[0]).not.toHaveProperty('wafContainerName');
    expect(payload.dnsRecords[0]).not.toHaveProperty('ovhRecordId');

    const stats = await restoreSnapshot(payload);
    const inst = byName('traefikInstance', 'corp-demo');
    const FIELDS = ['name', 'description', 'role', 'containerName', 'httpPort', 'httpsPort', 'dashboardPort', 'metricsPort', 'dockerEnabled', 'dockerNetwork',
      'dockerExposedByDefault', 'wafEnabled', 'wafMode', 'wafLevel', 'wafPort', 'wafExclusions', 'customConfig', 'externalNetworks', 'autoUpdate', 'positionX', 'positionY'];
    expect(pick(inst, FIELDS)).toEqual(pick(INSTANCE as unknown as Row, FIELDS));
    for (const k of ['status', 'configDirty', 'lastConfigAppliedAt', 'wafContainerName']) expect(inst).not.toHaveProperty(k);

    const eps = store.entryPoint.filter(e => e.traefikId === inst.id);
    const EP_FIELDS = ['name', 'port', 'transport', 'routingMode', 'tlsEnabled', 'certResolver', 'proxyProtocol', 'forwardedHeaders', 'readTimeoutSec', 'writeTimeoutSec', 'idleTimeoutSec', 'description'];
    expect(eps.map(e => pick(e, EP_FIELDS))).toEqual(INSTANCE.entryPoints.map(e => pick(e as unknown as Row, EP_FIELDS)));
    expect(stats.entryPoints.created).toBe(3);

    const dom = byName('domain', 'lab.example.test');
    expect(dom.traefikId).toBe(inst.id);
    const recs = store.dnsRecord.filter(r => r.domainId === dom.id);
    const R_FIELDS = ['subdomain', 'type', 'value', 'ttl', 'priority', 'traefikEnabled'];
    expect(recs.map(r => pick(r, R_FIELDS))).toEqual(RECORDS.map(r => pick(r as unknown as Row, R_FIELDS)));
    for (const r of recs) { expect(r).not.toHaveProperty('ovhRecordId'); expect(r).not.toHaveProperty('status'); }
    expect(stats.dnsRecords.created).toBe(2);
  });

  it('existing instance → skipped with its entry points untouched; existing DNS record identity → skipped', async () => {
    const { payload } = await captureFromSourceDb();
    store.traefikInstance.push({ id: 'keep', name: 'corp-demo' }); store.entryPoint.push({ id: 'k1', traefikId: 'keep', name: 'web', port: 80, transport: 'TCP' });
    store.domain.push({ id: 'dkeep', name: 'lab.example.test' }); store.dnsRecord.push({ id: 'rk', domainId: 'dkeep', subdomain: 'pve', type: 'A', value: 'old' });
    const stats = await restoreSnapshot(payload, { confirmed: true });
    expect(stats.instances.skipped).toBe(1);
    expect(stats.entryPoints.created).toBe(0);
    expect(store.entryPoint).toHaveLength(1);
    expect(stats.dnsRecords).toEqual({ created: 1, skipped: 1 });
    expect(store.dnsRecord.find(r => r.subdomain === 'pve')!.value).toBe('old');
  });

  it('legacy snapshot (4-field entry points, no new instance fields) → defaults, no error', async () => {
    const legacy = { instances: [{ name: 'old', role: 'MASTER', containerName: 'traefik-old', entryPoints: [{ name: 'web', port: 80, transport: 'TCP', tlsEnabled: false }] }] };
    const stats = await restoreSnapshot(legacy);
    const inst = byName('traefikInstance', 'old');
    for (const k of ['wafPort', 'wafExclusions', 'customConfig', 'externalNetworks', 'autoUpdate']) expect(inst[k]).toBeUndefined();
    expect(inst.wafMode).toBe('BLOCK');
    expect(store.entryPoint).toHaveLength(1);
    expect(store.entryPoint[0]).toMatchObject({ name: 'web', port: 80, transport: 'TCP', tlsEnabled: false });
    expect(store.entryPoint[0].routingMode).toBeUndefined();
    expect(stats.entryPoints.created).toBe(1);
  });

  it('duplicate entry points in an archive (same name, or same port+transport) keep the first only', async () => {
    const dup = { instances: [{ name: 'd', role: 'MASTER', containerName: 'traefik-d', entryPoints: [
      { name: 'web', port: 80, transport: 'TCP' }, { name: 'web', port: 81, transport: 'TCP' }, { name: 'other', port: 80, transport: 'TCP' }, { name: 'udp', port: 80, transport: 'UDP' },
    ] }] };
    const stats = await restoreSnapshot(dup);
    expect(store.entryPoint.map(e => `${e.name}:${e.port}/${e.transport}`)).toEqual(['web:80/TCP', 'udp:80/UDP']);
    expect(stats.entryPoints.created).toBe(2);
  });
});

describe('cleanups', () => {
  it('`replace` is no longer accepted; merge and no strategy are', () => {
    expect(RestoreSnapshotSchema.safeParse({ strategy: 'replace' }).success).toBe(false);
    expect(RestoreSnapshotSchema.safeParse({ strategy: 'merge' }).success).toBe(true);
    expect(RestoreSnapshotSchema.safeParse({}).success).toBe(true);
  });
  it('restore counters carry no dead `updated` field', async () => {
    const stats = await restoreSnapshot({ instances: [] });
    expect(stats.instances).toEqual({ created: 0, skipped: 0 });
  });
  it('restoreDomain refuses an exotic domain name (skip + warning), nothing created', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const stats = await restoreSnapshot({ domains: [{ name: '../etc/passwd' }, { name: 'sp ace.test' }, { name: 'ok.example.test' }] });
    expect(store.domain.map(d => d.name)).toEqual(['ok.example.test']);
    expect(stats.domains).toEqual({ created: 1, skipped: 2 });
    expect(warn.mock.calls.filter(c => String(c[0]).includes('invalid domain name'))).toHaveLength(2);
    warn.mockRestore();
  });
});
