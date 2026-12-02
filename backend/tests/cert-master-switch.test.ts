// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2b — the Master's TLS source switch and the acme.json import from the UI: the CLI's own code
 * (masterSwitch.ts) and guards, the same texts — Let's Encrypt staging where production is expected
 * (lot C1), Master HA on (lot C4); reserved to an administrator (403 ADMIN_ONLY); jobs the API runs
 * (the cert-manager never claims them), one at a time; enable recreates the Master on CD_FILES, the
 * rollback removes CD's files only after the recreate; the import re-issues nothing. No real switch:
 * Docker, the recreate and the config generation are recorded, not run.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

type Job = { id: string; kind: string; status: string; payload?: unknown; result?: unknown; error?: string | null; requestedBy?: string; createdAt: Date };
const db = { source: 'TRAEFIK_ACME', replicas: 1, acmeServer: null as string | null, jobs: [] as Job[], beatAt: new Date() };
const matches = (j: Job, w: { kind?: { in: string[] }; status?: string | { in: string[] }; id?: string }) =>
  (!w.kind || w.kind.in.includes(j.kind)) && (!w.id || j.id === w.id)
  && (!w.status || (typeof w.status === 'string' ? j.status === w.status : w.status.in.includes(j.status)));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: {
    findUnique: async () => ({ masterTlsSource: db.source, masterReplicas: db.replicas, acmeServer: db.acmeServer }),
    update: async ({ data }: { data: { masterTlsSource: string } }) => { calls.push(`settings:${data.masterTlsSource}`); db.source = data.masterTlsSource; return {}; },
  },
  traefikInstance: { findMany: async () => [{ id: 'm1', name: 'master', containerName: 'traefik-master' }] },
  issuedCertificate: { count: async () => 0, findUnique: async () => null, findMany: async () => [] },
  certManagerState: { findUnique: async () => ({ beatAt: db.beatAt, active: true }) },
  domain: { findMany: async () => [] },
  certJob: {
    create: async ({ data }: { data: Partial<Job> }) => { const j = { id: `j${db.jobs.length + 1}`, status: 'PENDING', createdAt: new Date(), ...data } as Job; db.jobs.push(j); return j; },
    findFirst: async ({ where }: { where: Parameters<typeof matches>[1] }) => db.jobs.filter((j) => matches(j, where)).at(where.status === 'PENDING' ? 0 : -1) ?? null,
    findUnique: async ({ where }: { where: { id: string } }) => db.jobs.find((j) => j.id === where.id) ?? null,
    findMany: async () => db.jobs,
    updateMany: async ({ where, data }: { where: Parameters<typeof matches>[1]; data: Partial<Job> }) => { const hit = db.jobs.filter((j) => matches(j, where)); hit.forEach((j) => Object.assign(j, data)); return { count: hit.length }; },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Job> }) => Object.assign(db.jobs.find((j) => j.id === where.id)!, data),
  },
} }));
const calls: string[] = [];
let role = 'ADMIN';
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role, status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/services/traefikService.js', () => ({ default: { generateConfig: async (id: string) => { calls.push(`generate:${id}`); return {}; } } }));
jest.unstable_mockModule('../src/services/containerUpdate/updateOperations.js', () => ({ recreateInstanceWithProgress: async (id: string) => { calls.push(`recreate:${id}`); } }));
let edge = false;
jest.unstable_mockModule('../src/services/traefik/dockerClient.js', () => ({ findContainerByName: async (n: string) => (n.endsWith('-edge') ? (edge ? { Id: 'e' } : null) : { Id: 'm', State: 'running' }), CONFIG_BASE_PATH: '/tmp/none', HOST_CONFIG_PATH: '/tmp/none', HOST_CERTS_PATH: '/tmp/none', TRAEFIK_IMAGE: 'traefik:test', LEGACY_FLAT_NETWORK: 'traefik_network', docker: {},
  controlNetworkName: (n: string) => `cd-ctrl-${n}`, isExternal: () => false, ensureControlNetwork: async () => {}, connectContainerToNetwork: async () => {}, disconnectContainerFromNetwork: async () => {}, removeNetworkIfExists: async () => {}, listNetworkContainerNames: async () => [] }));
jest.unstable_mockModule('../src/services/certSocle/master/acmeChannel.js', () => ({ ensureAcmeChannel: async () => { calls.push('acme-channel'); return true; } }));
const preflightState = { uncovered: [] as string[] };
jest.unstable_mockModule('../src/services/certSocle/master/preflight.js', () => ({ masterFilesPreflight: async () => {
  const { stagingWhereProductionExpected } = await import('../src/services/certSocle/directoryGuard.js');
  const directoryRefused = await stagingWhereProductionExpected();
  return { ok: !directoryRefused && !preflightState.uncovered.length, issuerOn: true, directory: 'd', production: !directoryRefused, directoryRefused, required: 2, served: 2, uncovered: preflightState.uncovered, expiringSoon: [] };
} }));
const imports: unknown[] = [];
jest.unstable_mockModule('../src/services/certSocle/master/acmeImport.js', () => ({
  masterAcmeFiles: async () => ['/x/letsencrypt/acme.json'],
  importAcmeFiles: async (files: string[], o: { apply?: boolean }) => { imports.push(o); return { files, applied: !!o.apply, imported: [{ names: ['a.example.net'], notAfter: new Date(), resolver: 'le' }, { names: ['b.example.net'], notAfter: new Date(), resolver: 'le' }], skipped: [{ what: 'c.example.net', reason: 'a newer or identical certificate is already stored' }], inRenewalWindow: [] }; },
}));
jest.unstable_mockModule('../src/services/certSocle/acmeOrder.js', () => ({ buildAcmeOrderPort: async () => { throw new Error('the import must never reach Let\'s Encrypt'); } }));

const router = (await import('../src/routes/certManager.js')).default;
const { stagingWhereProductionExpected } = await import('../src/services/certSocle/directoryGuard.js');
const { haBlocksDisable } = await import('../src/cli/certsMaster.js');
const { claimNext, failInterrupted } = await import('../src/services/certManager/jobRunner.js');
const { failInterruptedApiJobs } = await import('../src/services/certManager/masterJobs.js');
const app = express(); app.use(express.json()); app.use('/cert-manager', router);
const done = async (id: string) => { for (let i = 0; i < 100; i++) { const j = db.jobs.find((x) => x.id === id)!; if (j.status === 'DONE' || j.status === 'FAILED') return j; await new Promise((r) => setTimeout(r, 10)); } throw new Error('job never finished'); };

beforeEach(() => {
  Object.assign(db, { source: 'TRAEFIK_ACME', replicas: 1, acmeServer: null, jobs: [], beatAt: new Date() });
  calls.length = 0; imports.length = 0; role = 'ADMIN'; edge = false; preflightState.uncovered = [];
  process.env.CERT_ENGINE = 'local'; process.env.CERTS_ACME_DIRECTORY = 'production';
  jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'warn').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { delete process.env.CERTS_ACME_DIRECTORY; jest.restoreAllMocks(); });

describe('lot UI-2b — reserved to an administrator, visibly', () => {
  it('enable / disable / import / import preview → 403 ADMIN_ONLY for any other role; nothing queued, nothing switched', async () => {
    role = 'OPERATOR';
    for (const [m, p] of [['post', 'enable'], ['post', 'disable'], ['post', 'import'], ['get', 'import-preview']] as const) {
      const r = await request(app)[m](`/cert-manager/master/${p}`).expect(403);
      expect(r.body).toMatchObject({ code: 'ADMIN_ONLY', error: expect.stringMatching(/^Only an administrator may/) });
    }
    expect([db.jobs, calls]).toEqual([[], []]);
    await request(app).get('/cert-manager/master').expect(200); // reading the preflight stays open
  });
});

describe('lot UI-2b — the CLI\'s guards, the same texts', () => {
  it('enable onto Let\'s Encrypt staging where production is expected → 409 STAGING_REFUSED, the C1 guard\'s text, the preflight with it', async () => {
    process.env.CERTS_ACME_DIRECTORY = 'staging';
    const r = await request(app).post('/cert-manager/master/enable').expect(409);
    expect([r.body.code, r.body.error, r.body.preflight.directoryRefused]).toEqual(['STAGING_REFUSED', await stagingWhereProductionExpected(), await stagingWhereProductionExpected()]);
    expect([db.source, db.jobs.length]).toEqual(['TRAEFIK_ACME', 0]);
  });
  it('enable with the perimeter uncovered → 409 PREFLIGHT_FAILED (the CLI\'s message); the cert-manager silent → CERT_MANAGER_DOWN', async () => {
    preflightState.uncovered = ['shop.example.net'];
    expect((await request(app).post('/cert-manager/master/enable').expect(409)).body).toMatchObject({ code: 'PREFLIGHT_FAILED', error: 'preflight failed — import and/or issue-missing first, with the issuer on' });
    preflightState.uncovered = []; delete process.env.CERT_ENGINE; db.beatAt = new Date(Date.now() - 10 * 60_000);
    expect((await request(app).post('/cert-manager/master/enable').expect(409)).body.code).toBe('CERT_MANAGER_DOWN');
  });
  it('disable with Master HA on (replicas ≥ 2, or an edge left) → 409 HA_ACTIVE, the C4 guard\'s text', async () => {
    db.source = 'CD_FILES'; db.replicas = 2;
    let r = await request(app).post('/cert-manager/master/disable').expect(409);
    expect([r.body.code, r.body.error]).toEqual(['HA_ACTIVE', await haBlocksDisable()]);
    db.replicas = 1; edge = true;
    r = await request(app).post('/cert-manager/master/disable').expect(409);
    expect(r.body.error).toBe(await haBlocksDisable());
    expect([db.source, db.jobs.length]).toEqual(['CD_FILES', 0]);
  });
  it('already in that mode → 409 ALREADY', async () => {
    expect((await request(app).post('/cert-manager/master/disable').expect(409)).body.code).toBe('ALREADY');
  });
});

describe('lot UI-2b — the jobs, run by the API', () => {
  it('enable → a MASTER_ENABLE job: CD_FILES set, configs regenerated, the Master recreated; its steps read back', async () => {
    const r = await request(app).post('/cert-manager/master/enable').expect(202);
    expect(r.body.kind).toBe('MASTER_ENABLE');
    const j = await done(r.body.id);
    expect([j.status, db.source]).toEqual(['DONE', 'CD_FILES']);
    expect(calls).toEqual(['settings:CD_FILES', 'acme-channel', 'generate:m1', 'recreate:m1']);
    expect((j.result as { steps: string[] }).steps).toContain('master: recreated on CD_FILES');
  });
  it('disable → the C1 rollback order: settings back, the Master recreated, CD\'s files removed only after (config regenerated after the recreate)', async () => {
    db.source = 'CD_FILES';
    const j = await done((await request(app).post('/cert-manager/master/disable').expect(202)).body.id);
    expect(j.status).toBe('DONE');
    expect(calls).toEqual(['settings:TRAEFIK_ACME', 'generate:m1', 'recreate:m1', 'generate:m1']);
  });
  it('one at a time: a second request while one runs → 409 SWITCH_RUNNING', async () => {
    db.jobs.push({ id: 'busy', kind: 'ACME_IMPORT', status: 'RUNNING', createdAt: new Date() });
    expect((await request(app).post('/cert-manager/master/enable').expect(409)).body.code).toBe('SWITCH_RUNNING');
  });
  it('import → an ACME_IMPORT job: applied, counts read back, no Let\'s Encrypt call; the preview applies nothing', async () => {
    const preview = await request(app).get('/cert-manager/master/import-preview').expect(200);
    expect([preview.body.applied, preview.body.imported.length, preview.body.skipped.length]).toEqual([false, 2, 1]);
    const j = await done((await request(app).post('/cert-manager/master/import').expect(202)).body.id);
    expect([j.status, (j.result as { imported: unknown[] }).imported.length, (j.result as { skipped: unknown[] }).skipped.length]).toEqual(['DONE', 2, 1]);
    expect(imports).toEqual([{ apply: false }, { apply: true }]);
    expect(JSON.stringify(j.result)).not.toMatch(/PRIVATE KEY|privateKey/);
  });
  it('the cert-manager never claims nor fails the API\'s jobs; an API restart fails its own interrupted ones', async () => {
    db.jobs.push({ id: 'a', kind: 'MASTER_ENABLE', status: 'PENDING', createdAt: new Date() }, { id: 'b', kind: 'ACME_IMPORT', status: 'RUNNING', createdAt: new Date() });
    expect(await claimNext()).toBeNull();
    expect(await failInterrupted()).toBe(0);
    expect(await failInterruptedApiJobs()).toBe(2);
    expect(db.jobs.map((j) => j.status)).toEqual(['FAILED', 'FAILED']);
  });
});
