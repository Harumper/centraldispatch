// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot CM — the engine moved to the cert-manager, on fakes:
 *  - outside the cert-manager, an issuance is an ISSUE job (no ACME port built in the API), its
 *    outcome read back; the config generation and a stored certificate queue ONE SYNC_TLS;
 *  - the cert-manager claims jobs conditionally, runs SYNC_TLS even inert, refuses issuing jobs
 *    while inert, fails a job left RUNNING by a restart;
 *  - its HTTP endpoint answers HTTP-01 tokens and /health (503 before the first heartbeat).
 */
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Row = Record<string, any>;
const jobs: Row[] = [];
let seq = 0;
const http01 = new Map<string, string>();
const matches = (j: Row, w: Row = {}) => Object.entries(w).every(([k, v]) => (v && typeof v === 'object' && 'in' in v ? (v as { in: unknown[] }).in.includes(j[k]) : j[k] === v));
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  certJob: {
    create: async ({ data }: Row) => { const j = { id: `job-${++seq}`, status: 'PENDING', createdAt: new Date(Date.now() + seq), ...data }; jobs.push(j); return j; },
    findFirst: async ({ where }: Row) => jobs.filter((j) => matches(j, where)).sort((a, b) => a.createdAt - b.createdAt)[0] ?? null,
    findUniqueOrThrow: async ({ where }: Row) => { const j = jobs.find((x) => x.id === where.id); if (!j) throw new Error('nf'); return j; },
    updateMany: async ({ where, data }: Row) => { const hit = jobs.filter((j) => matches(j, where)); hit.forEach((j) => Object.assign(j, data)); return { count: hit.length }; },
    update: async ({ where, data }: Row) => Object.assign(jobs.find((j) => j.id === where.id)!, data),
  },
  appSettings: { findUnique: async () => ({ masterTlsSource: 'CD_FILES', acmeDelegationZone: null }) },
  traefikInstance: { findMany: async () => [] },
  acmeHttpChallenge: { findUnique: async ({ where }: Row) => (http01.has(where.token) ? { keyAuthorization: http01.get(where.token), expiresAt: new Date(Date.now() + 60_000) } : null) },
} }));
const built: string[] = [];
jest.unstable_mockModule('../src/services/certSocle/acmeOrder.js', () => ({ buildAcmeOrderPort: async () => { built.push('acme'); throw new Error('the API must never build an ACME port'); } }));

const { issueAndStore } = await import('../src/services/certSocle/certIssuance.js');
const { syncOrRequestMasterTls, refreshMasterTls } = await import('../src/services/certSocle/master/masterTls.js');
const { executeJob, claimNext, failInterrupted, drainJobs } = await import('../src/services/certManager/jobRunner.js');
const { createCertManagerHandler } = await import('../src/certManager/server.js');

beforeEach(() => { jobs.length = 0; built.length = 0; delete process.env.CERT_ENGINE; delete process.env.CD_ROLE; });
afterEach(() => { process.env.CERT_ENGINE = 'local'; delete process.env.EXP02_WILDCARD_ISSUER; });

/** The cert-manager side, played by the test: complete the next pending job like runOne does. */
async function completeNext(result: unknown) {
  for (let i = 0; i < 100 && !jobs.some((j) => j.status === 'PENDING'); i++) await new Promise((r) => setTimeout(r, 10));
  const j = jobs.find((x) => x.status === 'PENDING')!;
  Object.assign(j, { status: 'DONE', result, finishedAt: new Date() });
  return j;
}

describe('lot CM — the API never runs the engine', () => {
  it('issueAndStore outside the cert-manager → an ISSUE job, the outcome read back, no ACME port built', async () => {
    process.env.EXP02_WILDCARD_ISSUER = '1';
    const pending = issueAndStore({ names: ['a.example.com'] });
    const job = await completeNext({ id: 'cert-1', names: ['a.example.com'], directory: 'd', custody: 'CENTRAL', fingerprint: 'f', notAfter: '2027-01-01T00:00:00.000Z' });
    const r = await pending;
    expect(job).toMatchObject({ kind: 'ISSUE', payload: { names: ['a.example.com'], challenge: 'DNS01', custody: 'CENTRAL' }, requestedBy: 'api' });
    expect([r.id, r.notAfter instanceof Date, built]).toEqual(['cert-1', true, []]);
  });
  it('a failed ISSUE job is the caller\'s error', async () => {
    process.env.EXP02_WILDCARD_ISSUER = '1';
    const pending = issueAndStore({ names: ['a.example.com'] });
    for (let i = 0; i < 100 && !jobs.length; i++) await new Promise((r) => setTimeout(r, 10));
    Object.assign(jobs[0], { status: 'FAILED', error: 'urn:acme:error:dns' });
    await expect(pending).rejects.toThrow(/ISSUE failed: urn:acme:error:dns/);
  });
  it('the config generation and a stored certificate queue ONE SYNC_TLS — no file written by the API', async () => {
    await syncOrRequestMasterTls('/nonexistent/traefik-x/dynamic', { masterTlsSource: 'CD_FILES' });
    await syncOrRequestMasterTls('/nonexistent/traefik-x/dynamic', { masterTlsSource: 'CD_FILES' });
    expect(await refreshMasterTls()).toBe(0);
    expect(jobs.map((j) => [j.kind, j.status])).toEqual([['SYNC_TLS', 'PENDING']]);
  });
});

describe('lot CM — the cert-manager runs the jobs', () => {
  it('SYNC_TLS runs even inert; an issuing job is refused while inert', async () => {
    expect(await executeJob({ kind: 'SYNC_TLS', payload: {} })).toEqual({ masters: 0 });
    await expect(executeJob({ kind: 'ISSUE', payload: { names: ['a.example.com'] } })).rejects.toThrow(/inert/);
    await expect(executeJob({ kind: 'RENEW', payload: { certificateId: 'x' } })).rejects.toThrow(/inert/);
  });
  it('claims oldest first, conditionally (never twice); drains in order; outcome written back', async () => {
    process.env.CD_ROLE = 'cert-manager';
    jobs.push({ id: 'a', kind: 'SYNC_TLS', status: 'PENDING', createdAt: new Date(1) }, { id: 'b', kind: 'ISSUE', status: 'PENDING', createdAt: new Date(2), payload: {} });
    const first = await claimNext();
    expect([first?.id, jobs[0].status]).toEqual(['a', 'RUNNING']);
    jobs[0].status = 'PENDING';
    expect(await drainJobs()).toBe(2);
    expect(jobs.map((j) => [j.id, j.status])).toEqual([['a', 'DONE'], ['b', 'FAILED']]);
    expect(jobs[1].error).toMatch(/inert/);
  });
  it('a job left RUNNING by a restart is failed at start, never lost', async () => {
    jobs.push({ id: 'r', kind: 'ISSUE', status: 'RUNNING', createdAt: new Date() });
    expect(await failInterrupted()).toBe(1);
    expect(jobs[0]).toMatchObject({ status: 'FAILED', error: expect.stringMatching(/interrupted/) });
  });
});

describe('lot CM — its HTTP endpoint (HTTP-01 + health)', () => {
  it('answers a known token, 404 otherwise; /health 503 then the summary', async () => {
    http01.set('t'.repeat(20), 'KEYAUTH');
    let health: unknown = null;
    const server = http.createServer(createCertManagerHandler(() => health));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const get = async (p: string) => { const r = await fetch(base + p); return [r.status, await r.text()]; };
    expect(await get(`/.well-known/acme-challenge/${'t'.repeat(20)}`)).toEqual([200, 'KEYAUTH']);
    expect(await get(`/.well-known/acme-challenge/${'u'.repeat(20)}`)).toEqual([404, 'Not found']);
    expect((await get('/health'))[0]).toBe(503);
    health = { status: 'inert', managed: 0 };
    expect(await get('/health')).toEqual([200, '{"status":"inert","managed":0}']);
    expect((await get('/anything'))[0]).toBe(404);
    server.close();
  });
});
