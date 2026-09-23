/**
 * 🔴 Restore on a FRESH database. Before: parentId/traefikId were reinjected
 * with the source DB's UUIDs → FK violation → restore aborted mid-way, no
 * transaction, partial state. Now: FKs resolved by name, parent-first with a
 * fixup pass, one transaction (rollback on failure), and a non-empty target DB
 * requires confirmation.
 *
 * Prisma is an in-memory fake: tables + minimal where-matching + a $transaction
 * that snapshots the store and rolls it back when the callback throws.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = Record<string, unknown>;
const store: Record<string, Row[]> = {};
const TABLES = ['traefikInstance', 'domain', 'ovhCredential', 'service', 'backend', 'route', 'user', 'middlewarePreset', 'localCertificate', 'dynHostConfig'];
let seq = 0;
const newId = (t: string) => `${t}-new-${++seq}`;

const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([k, v]) => {
  if (k === 'backends' || k === 'AND' || k === 'OR') return false; // nested queries: no match
  return row[k] === v;
});
const model = (table: string) => ({
  findMany: async () => store[table],
  count: async () => store[table].length,
  findFirst: async ({ where }: { where: Row }) => store[table].find(r => matches(r, where)) ?? null,
  findUnique: async ({ where }: { where: Row }) => store[table].find(r => matches(r, where)) ?? null,
  create: async ({ data }: { data: Row }) => {
    const { backends, ...rest } = data as Row & { backends?: { create: Row[] } };
    if (table === 'route' && rest.serviceUrl === 'BOOM') throw new Error('injected failure');
    const row = { id: newId(table), ...rest, ...(backends ? { backends: backends.create } : {}) };
    store[table].push(row); return row;
  },
  update: async ({ where, data }: { where: Row; data: Row }) => {
    const row = store[table].find(r => matches(r, where))!; Object.assign(row, data); return row;
  },
});
const fakePrisma: Record<string, unknown> = Object.fromEntries(TABLES.map(t => [t, model(t)]));
fakePrisma.$transaction = async (fn: (tx: unknown) => Promise<unknown>) => {
  const backup = JSON.parse(JSON.stringify(store));
  try { return await fn(fakePrisma); } catch (e) { for (const t of TABLES) store[t] = backup[t]; throw e; }
};
jest.unstable_mockModule('../src/config/database.js', () => ({ default: fakePrisma, prisma: fakePrisma }));

const { restoreSnapshot, RestoreConfirmationRequiredError } = await import('../src/services/snapshot/snapshotRestorer.js');

// Snapshot taken on database A (old UUIDs), with the name references the collector now captures.
const payload = {
  ovhCredentials: [{ name: 'ovh-main', appKey: 'k', appSecret: 's', consumerKey: 'c', endpoint: 'ovh-eu' }],
  instances: [
    // child listed BEFORE its parent on purpose
    { name: 'corp-demo', role: 'DISPATCHER', containerName: 'traefik-corp-demo', parentId: 'old-master-uuid', parentName: 'master' },
    { name: 'master', role: 'MASTER', containerName: 'traefik-master', parentId: null, parentName: null },
  ],
  domains: [{
    name: 'lab.example.test', provider: 'OVH', certificateType: 'LETSENCRYPT',
    traefikId: 'old-corp-demo-uuid', traefikName: 'corp-demo', ovhCredentialId: 'old-ovh-uuid', ovhCredentialName: 'ovh-main',
  }],
  services: [{ name: 'pve', type: 'HTTP', backends: [{ host: '10.0.0.50', port: 8006, protocol: 'https', weight: 1 }] }],
  routes: [{ name: 'pve', domainName: 'lab.example.test', serviceName: 'pve', subdomain: 'pve', serviceUrl: 'https://10.0.0.50:8006' }],
};

const byName = (table: string, name: string) => store[table].find(r => r.name === name)!;

beforeEach(() => { for (const t of TABLES) store[t] = []; seq = 0; });

describe('fresh database', () => {
  it('rebuilds the graph with every FK resolved by name to the NEW ids', async () => {
    const stats = await restoreSnapshot(payload);

    const master = byName('traefikInstance', 'master');
    const corp-demo = byName('traefikInstance', 'corp-demo');
    const ovh = byName('ovhCredential', 'ovh-main');
    const domain = byName('domain', 'lab.example.test');
    const service = byName('service', 'pve');
    const route = byName('route', 'pve');

    expect(corp-demo.parentId).toBe(master.id);                 // child created first, fixed up
    expect(corp-demo.parentId).not.toBe('old-master-uuid');
    expect(domain.traefikId).toBe(corp-demo.id);
    expect(domain.ovhCredentialId).toBe(ovh.id);
    expect(route.domainId).toBe(domain.id);
    expect(route.serviceId).toBe(service.id);
    expect((service.backends as Row[])[0].backendId).toBe(byName('backend', 'auto-10-0-0-50').id);
    expect(stats.instances.created).toBe(2);
    expect(stats.domains.created).toBe(1);
    expect(stats.routes.created).toBe(1);
  });

  it('rolls everything back when a record fails mid-way (no partial state)', async () => {
    const broken = { ...payload, routes: [{ ...payload.routes[0], serviceUrl: 'BOOM' }] };
    await expect(restoreSnapshot(broken)).rejects.toThrow('injected failure');
    for (const t of TABLES) expect(store[t]).toHaveLength(0);
  });
});

describe('same database (ids still exist)', () => {
  it('skips existing records and keeps links through the existing ids', async () => {
    store.traefikInstance.push({ id: 'old-master-uuid', name: 'master' }, { id: 'old-corp-demo-uuid', name: 'corp-demo', parentId: 'old-master-uuid' });
    store.ovhCredential.push({ id: 'old-ovh-uuid', name: 'ovh-main' });
    const stats = await restoreSnapshot(payload, { confirmed: true });
    expect(stats.instances.skipped).toBe(2);
    expect(byName('domain', 'lab.example.test')).toMatchObject({ traefikId: 'old-corp-demo-uuid', ovhCredentialId: 'old-ovh-uuid' });
  });

  it('legacy snapshot without names on a fresh DB: unresolvable ids become null with a warning, no exception', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const legacy = {
      instances: [{ name: 'corp-demo', role: 'DISPATCHER', containerName: 'traefik-corp-demo', parentId: 'ghost-parent' }],
      domains: [{ name: 'lab.example.test', traefikId: 'ghost-instance', ovhCredentialId: 'ghost-ovh' }],
    };
    await expect(restoreSnapshot(legacy)).resolves.toBeDefined();
    expect(byName('traefikInstance', 'corp-demo').parentId).toBeNull();
    expect(byName('domain', 'lab.example.test')).toMatchObject({ traefikId: null, ovhCredentialId: null });
    expect(warn.mock.calls.map(c => String(c[0])).filter(m => m.includes('cannot resolve'))).toHaveLength(3);
    warn.mockRestore();
  });
});

describe('non-empty target database', () => {
  it('is refused without confirmation (409 material), accepted with it, and never gated for a dry run', async () => {
    store.domain.push({ id: 'd-existing', name: 'other.example.test' });
    await expect(restoreSnapshot(payload)).rejects.toBeInstanceOf(RestoreConfirmationRequiredError);
    await expect(restoreSnapshot(payload)).rejects.toMatchObject({ requiresConfirmation: true, existing: { instances: 0, domains: 1, services: 0, routes: 0 } });
    expect(store.traefikInstance).toHaveLength(0); // nothing written by the refusal

    const dry = await restoreSnapshot(payload, { dryRun: true });
    expect(dry.instances.created).toBe(2);
    expect(store.traefikInstance).toHaveLength(0);

    const stats = await restoreSnapshot(payload, { confirmed: true });
    expect(stats.instances.created).toBe(2);
    expect(store.domain).toHaveLength(2);
  });
});
