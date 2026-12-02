// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-2a — the UI's lifecycle actions go through the SAME guards as the CLI before a job is written
 * (refused at once, with the reason and a code): Let's Encrypt STAGING where production is expected
 * (lot C1, `stagingWhereProductionExpected`, as `certsMaster issue-missing`), a cert-manager down or
 * inert (no job « into the void »); the right job otherwise. Trim: an ISSUE of a free name set is no longer
 * accepted from here (400, nothing queued); the ISSUE job itself stays the socle's, and the cert-manager
 * still re-checks the directory when it runs CD's own. The certificate
 * check runs the probe sweep once at a time and answers counts.
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express from 'express';
import request from 'supertest';

const STAGING = 'https://acme-staging-v02.api.letsencrypt.org/directory';
const db = { acmeServer: null as string | null, productionStored: 0, beatAt: new Date() as Date | null, active: true, certs: ['c0ffee00-0000-4000-8000-000000000001'], jobs: [] as Array<Record<string, unknown>> };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  appSettings: { findUnique: async () => ({ acmeServer: db.acmeServer, masterTlsSource: 'TRAEFIK_ACME' }) },
  issuedCertificate: { count: async () => db.productionStored, findUnique: async ({ where }: { where: { id: string } }) => (db.certs.includes(where.id) ? { id: where.id } : null), findMany: async () => [] },
  domain: { findMany: async () => [{ name: 'shop.example.net' }, { name: 'example.org' }] },
  certManagerState: { findUnique: async () => (db.beatAt ? { beatAt: db.beatAt, active: db.active } : null) },
  certJob: { create: async ({ data }: { data: Record<string, unknown> }) => { const j = { id: `job-${db.jobs.length + 1}`, status: 'PENDING', ...data }; db.jobs.push(j); return j; }, findUnique: async () => null, findMany: async () => [] },
} }));
jest.unstable_mockModule('../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_r: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
jest.unstable_mockModule('../src/services/certManager/certManagerContainer.js', () => ({ recreateCertManager: async () => ({}), certManagerContainerInfo: async () => ({ image: 'cd/api:1.4.2', imageId: 'sha256:abc', state: 'running', status: 'Up 3 hours' }) }));
let sweepGate: (() => void) | null = null;
const sweep = jest.fn(async () => { await new Promise<void>((r) => { sweepGate = r; }); return { checked: 3, statuses: { 'a.fr': 'OK', 'b.fr': 'OK', 'c.fr': 'EXPIRING' }, notified: ['c.fr'] }; });
jest.unstable_mockModule('../src/services/scheduler/certSweep.js', () => ({ runCertSweep: sweep, runRecordedCertSweep: sweep })); // lot 2: the « run now » records its finish time
const issued: unknown[] = [];
jest.unstable_mockModule('../src/services/certSocle/certIssuance.js', () => ({ issueAndStore: async (req: unknown) => { issued.push(req); return { id: 'x' }; } }));

const router = (await import('../src/routes/certManager.js')).default;
const { executeJob } = await import('../src/services/certManager/jobRunner.js');
const app = express(); app.use(express.json()); app.use('/cert-manager', router);
const post = (body: unknown) => request(app).post('/cert-manager/jobs').send(body as object);

beforeEach(() => {
  Object.assign(db, { acmeServer: null, productionStored: 0, beatAt: new Date(), active: true, jobs: [] });
  process.env.CERTS_ACME_DIRECTORY = 'production'; issued.length = 0;
  jest.spyOn(console, 'log').mockImplementation(() => {}); jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { delete process.env.CERTS_ACME_DIRECTORY; delete process.env.EXP02_WILDCARD_ISSUER; jest.restoreAllMocks(); });

describe('lot UI-2a — every action is the right job', () => {
  it('renew → RENEW', async () => {
    await post({ kind: 'RENEW', certificateId: db.certs[0] }).expect(202);
    expect(db.jobs.map((j) => [j.kind, j.payload])).toEqual([['RENEW', { certificateId: db.certs[0] }]]);
  });
  it('certificates top refonte lot 1: ISSUE_MISSING is refused from here too (400, schema), nothing queued', async () => {
    for (const body of [{ kind: 'ISSUE_MISSING' }, { kind: 'ISSUE_MISSING', max: 3 }]) await post(body).expect(400);
    expect(db.jobs).toEqual([]);
  });
  it('trim: an ISSUE of a free name set is refused (400, schema), nothing queued — whatever the names', async () => {
    for (const names of [['shop.example.net'], ['shop.example.net', 'evil.example.com'], ['*.shop.example.net']]) await post({ kind: 'ISSUE', names }).expect(400);
    expect(db.jobs).toEqual([]);
  });
  it('an unknown certificate is a 404, nothing queued', async () => {
    await post({ kind: 'RENEW', certificateId: 'c0ffee00-0000-4000-8000-0000000000ff' }).expect(404);
    expect(db.jobs).toEqual([]);
  });
});

describe('lot UI-2a — the CLI\'s guards, refused at once with the reason', () => {
  it('STAGING where production is expected: the ISSUE_MISSING JOB (the CLI\'s and the socle\'s) is still refused, the same text as the CLI', async () => {
    process.env.CERTS_ACME_DIRECTORY = 'staging'; process.env.EXP02_WILDCARD_ISSUER = '1';
    const { stagingWhereProductionExpected } = await import('../src/services/certSocle/directoryGuard.js');
    const cli = await stagingWhereProductionExpected();
    await expect(executeJob({ kind: 'ISSUE_MISSING', payload: {} })).rejects.toThrow(cli!);
    expect(issued).toEqual([]);
  });
  it('the cert-manager down or inert → 409, nothing queued; SYNC_TLS only needs it alive', async () => {
    db.beatAt = new Date(Date.now() - 10 * 60_000);
    expect((await post({ kind: 'RENEW', certificateId: db.certs[0] }).expect(409)).body.code).toBe('CERT_MANAGER_DOWN');
    db.beatAt = new Date(); db.active = false;
    expect((await post({ kind: 'RENEW', certificateId: db.certs[0] }).expect(409)).body.code).toBe('CERT_MANAGER_INERT');
    expect(db.jobs).toEqual([]);
    await post({ kind: 'SYNC_TLS' }).expect(202);
  });
  it('the cert-manager re-checks the directory on every ISSUE (lot E4: no consumer path around the guard any more)', async () => {
    process.env.CERTS_ACME_DIRECTORY = 'staging'; process.env.EXP02_WILDCARD_ISSUER = '1';
    await expect(executeJob({ kind: 'ISSUE', payload: { names: ['shop.example.net'] } })).rejects.toThrow(/STAGING/);
    await expect(executeJob({ kind: 'ISSUE', payload: { names: ['shop.example.net'], consumerId: 'agent-1' } })).rejects.toThrow(/STAGING/); // a stale payload field changes nothing
    expect(issued).toEqual([]);
  });
});

describe('lot UI-2a — the certificate check', () => {
  it('runs the probe sweep and answers counts; a second one while it runs → 409', async () => {
    const first = request(app).post('/cert-manager/check').then((r) => r);
    await new Promise((r) => setTimeout(r, 50));
    expect((await request(app).post('/cert-manager/check').expect(409)).body.code).toBe('CHECK_RUNNING');
    sweepGate!();
    const r = await first;
    expect([r.status, r.body]).toEqual([200, { checked: 3, statuses: { OK: 2, EXPIRING: 1 }, notified: 1 }]);
    expect(sweep).toHaveBeenCalledTimes(1);
  });
});
