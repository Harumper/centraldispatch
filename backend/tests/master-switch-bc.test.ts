// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot B+C — a coherent Master TLS source switch:
 *  C: the static drift reads the settings FRESH — after a switch to CD_FILES (written straight to the
 *     database, possibly by the CLI in another process) a stale settings cache made the Master « need »
 *     its ACME credential back: credential-env forever after every recreate;
 *  B: enable RECREATES the Master (the CLI too, by default; --no-recreate says it did not); a Master
 *     without a container is an explicit error — never « done ».
 * Docker, the config generation and the recreate are recorded, never run.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const db = { source: 'CD_FILES', deployed: true, jobs: [] as Array<Record<string, unknown>> };
const calls: string[] = [];
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: {
    findUnique: async () => ({ id: 'default', masterTlsSource: db.source, acmeChallengeType: 'DNS', acmeCredentialId: 'c1', masterReplicas: 1, acmeServer: null }),
    update: async ({ data }: { data: { masterTlsSource: string } }) => { calls.push(`settings:${data.masterTlsSource}`); db.source = data.masterTlsSource; return {}; },
  },
  dnsCredential: { findUnique: async () => ({ id: 'c1', provider: 'OVH', appKey: 'k', updatedAt: new Date('2026-10-01T00:00:00Z') }), findMany: async () => [] },
  traefikInstance: {
    findUnique: async () => ({ entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }], domains: [], children: [] }),
    findMany: async () => [{ id: 'm1', name: 'master', containerName: 'traefik-main' }],
  },
  issuedCertificate: { count: async () => 0 },
  certManagerState: { findUnique: async () => ({ beatAt: new Date(), active: true }) },
  domain: { count: async () => 0 },
  certJob: {
    create: async ({ data }: { data: Record<string, unknown> }) => { const j = { id: `j${db.jobs.length + 1}`, status: 'PENDING', createdAt: new Date(), ...data }; db.jobs.push(j); return j; },
    findFirst: async ({ where }: { where: { status?: string | { in: string[] } } }) => db.jobs.find((j) => (typeof where.status === 'string' ? j.status === where.status : !where.status || where.status.in.includes(j.status as string))) ?? null,
    findUnique: async ({ where }: { where: { id: string } }) => db.jobs.find((j) => j.id === where.id) ?? null,
    updateMany: async ({ where, data }: { where: { id?: string; status?: string }; data: Record<string, unknown> }) => { const hit = db.jobs.filter((j) => (!where.id || j.id === where.id) && (!where.status || j.status === where.status)); hit.forEach((j) => Object.assign(j, data)); return { count: hit.length }; },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(db.jobs.find((j) => j.id === where.id)!, data),
  },
} }));
// C: the settings CACHE is stale (still TRAEFIK_ACME) — the drift must not use it
jest.unstable_mockModule('../src/services/appSettingsService.js', () => ({ getSettings: async () => ({ masterTlsSource: 'TRAEFIK_ACME', acmeChallengeType: 'DNS', acmeCredentialId: 'c1' }), refreshSettings: async () => { calls.push('settings-cache-refreshed'); return {}; }, onSettingsChange: () => () => {}, resolveTraefikImage: async () => 'traefik:test' }));
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ findContainerByName: async (n: string) => (n.endsWith('-edge') || !db.deployed ? null : { Id: 'x', State: 'running' }), docker: {}, CONFIG_BASE_PATH: '/tmp/none-bc',
  HOST_CONFIG_PATH: '/tmp/none', HOST_CERTS_PATH: '/tmp/none', TRAEFIK_IMAGE: 'traefik:test', LEGACY_FLAT_NETWORK: 'traefik_network',
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, ensureControlNetwork: async () => {}, connectContainerToNetwork: async () => {},
  disconnectContainerFromNetwork: async () => {}, removeNetworkIfExists: async () => {}, listNetworkContainerNames: async () => [] }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { generateConfig: async (id: string) => { calls.push(`generate:${id}`); return {}; } } }));
jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({ recreateInstanceWithProgress: async (id: string) => { calls.push(`recreate:${id}`); } }));
jest.unstable_mockModule('../src/services/certSocle/master/acmeChannel.js', () => ({ ensureAcmeChannel: async () => true }));
jest.unstable_mockModule('../src/services/certSocle/master/preflight.js', () => ({ masterFilesPreflight: async () => ({ ok: true, issuerOn: true, directory: 'd', production: true, directoryRefused: null, required: 1, served: 1, uncovered: [], expiringSoon: [] }) }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));

const { computeStaticDrift } = await import('../src/services/traefik/driftCompute.js');
const { envFingerprint, ENV_FINGERPRINT_LABEL, STATIC_HASH_LABEL } = await import('../src/services/traefik/staticDrift.js');
const { main } = await import('../src/cli/certsMaster.js');
const router = (await import('../src/routes/certManager.js')).default;
const app = express(); app.use(express.json()); app.use('/cert-manager', router);
const master = { id: 'm1', role: 'MASTER', parentId: null, containerName: 'traefik-main' };
const scope = { role: 'MASTER', parentId: null, entryPoints: [{ routingMode: 'HTTPS', certResolver: 'letsencrypt' }], domains: [], children: [] };
const cred = { id: 'c1', provider: 'OVH', appKey: 'k', updatedAt: new Date('2026-10-01T00:00:00Z') };
/** The labels a container gets at creation in this mode (containerCreator: envFingerprint of the creation context). */
const createdIn = (masterTlsSource: string) => ({ Config: { Labels: { [STATIC_HASH_LABEL]: 'h', [ENV_FINGERPRINT_LABEL]: envFingerprint({ globalSettings: { masterTlsSource, acmeChallengeType: 'DNS' } as never, ovhCredential: cred as never, extraCredentials: [] }, scope as never) } }, State: { StartedAt: new Date().toISOString() } }) as never;

beforeEach(() => { Object.assign(db, { source: 'CD_FILES', deployed: true, jobs: [] }); calls.length = 0; process.env.CERT_ENGINE = 'local'; jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {}); });

describe('lot C — the drift after a switch', () => {
  it('a Master recreated in CD_FILES (no credential injected) does NOT ask to be recreated — even with a stale settings cache', async () => {
    expect(await computeStaticDrift(master, createdIn('CD_FILES'))).toMatchObject({ recreateRequired: false, reasons: [] });
  });
  it('sanity: a Master still created on TRAEFIK_ACME (credential injected) after the switch IS flagged', async () => {
    expect(await computeStaticDrift(master, createdIn('TRAEFIK_ACME'))).toMatchObject({ recreateRequired: true, reasons: ['credential-env'] });
  });
});

describe('lot B — enable recreates, or says why not', () => {
  it('CLI: enable RECREATES by default (and refreshes this process\'s settings cache)', async () => {
    db.source = 'TRAEFIK_ACME';
    expect(await main(['enable'])).toBe(0);
    expect(calls).toEqual(['settings:CD_FILES', 'settings-cache-refreshed', 'generate:m1', 'recreate:m1']);
  });
  it('CLI: --no-recreate regenerates only, and says NOT recreated', async () => {
    db.source = 'TRAEFIK_ACME';
    const out: string[] = []; (console.log as unknown as jest.Mock).mockImplementation((m: unknown) => { out.push(String(m)); });
    expect(await main(['enable', '--no-recreate'])).toBe(0);
    expect(calls).not.toContain('recreate:m1');
    expect(out.join('\n')).toMatch(/NOT recreated/);
  });
  it('a Master without a container: the CLI throws (never « done »), the UI job FAILS with why', async () => {
    db.source = 'TRAEFIK_ACME'; db.deployed = false;
    await expect(main(['enable'])).rejects.toThrow(/no container to recreate for: master \(traefik-main\) — deploy it to apply/);
    db.source = 'TRAEFIK_ACME';
    const r = await request(app).post('/cert-manager/master/enable').expect(202);
    for (let i = 0; i < 100 && !['DONE', 'FAILED'].includes(db.jobs.find((j) => j.id === r.body.id)!.status as string); i++) await new Promise((res) => setTimeout(res, 10));
    expect(db.jobs.find((j) => j.id === r.body.id)).toMatchObject({ status: 'FAILED', error: expect.stringMatching(/no container to recreate for: master/) });
  });
});
