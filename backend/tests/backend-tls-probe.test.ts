// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 2 — the backend TLS probe, against REAL local servers (a throwaway CA + certificate minted
 * with openssl, nothing stored): valid chain for the expected name, invalid against the public roots, a
 * backend reached by IP without that IP in its certificate, plain HTTP only, a port nobody listens on, and
 * the SSRF guard. Then the junction side: facts persisted, a failed probe keeps them, debounce and force;
 * and the scheduled sweep (brique 2-bis): stale or never-probed only, bounded, an unreachable one rests.
 * The servers listen on the container's private address — the SSRF guard refuses loopback, by design.
 */
import { describe, it, expect, jest, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { tmpdir, networkInterfaces } from 'os';
import path from 'path';
import tls from 'tls';
import http from 'http';
import net from 'net';

type Row = Record<string, any>;
const db = { junctions: [] as Row[], updates: [] as Row[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  serviceBackend: {
    findMany: async () => db.junctions,
    update: async (a: { where: { id: string }; data: Row }) => { db.updates.push({ id: a.where.id, ...a.data }); return {}; },
  },
} }));

const { probeBackendTls, isPlainAnswer } = await import('../src/services/backendProbe/backendTlsProbe.js');
const { probeServiceJunctions, probeUpdate, DEBOUNCE_MS } = await import('../src/services/backendProbe/junctionProbe.js');
const { dueForSweep, runBackendProbeSweep, MAX_PER_SWEEP, RETRY_MS } = await import('../src/services/scheduler/backendProbeSweep.js');

const ip = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;
const dir = mkdtempSync(path.join(tmpdir(), 'tls-probe-'));
const pem = (f: string) => readFileSync(path.join(dir, f), 'utf8');
const ossl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
let tlsServer: tls.Server; let httpServer: http.Server; let tlsPort = 0; let httpPort = 0; let closedPort = 0;

beforeAll(async () => {
  ossl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.crt', '-days', '2', '-subj', '/CN=Probe Test CA');
  ossl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'srv.key', '-out', 'srv.csr', '-subj', '/CN=app.test');
  writeFileSync(path.join(dir, 'ext.cnf'), 'subjectAltName=DNS:app.test\n');
  ossl('x509', '-req', '-in', 'srv.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'srv.crt', '-days', '2', '-extfile', 'ext.cnf');
  tlsServer = tls.createServer({ key: pem('srv.key'), cert: pem('srv.crt') }, (s) => s.end());
  httpServer = http.createServer((_q, r) => { r.writeHead(200); r.end('ok'); });
  await new Promise<void>((r) => tlsServer.listen(0, '0.0.0.0', r));
  await new Promise<void>((r) => httpServer.listen(0, '0.0.0.0', r));
  tlsPort = (tlsServer.address() as net.AddressInfo).port;
  httpPort = (httpServer.address() as net.AddressInfo).port;
  const tmp = net.createServer(); await new Promise<void>((r) => tmp.listen(0, '0.0.0.0', r));
  closedPort = (tmp.address() as net.AddressInfo).port; await new Promise((r) => tmp.close(r)); // free again: nobody listens
});
afterAll(async () => {
  await new Promise((r) => tlsServer?.close(r)); await new Promise((r) => httpServer?.close(r));
  rmSync(dir, { recursive: true, force: true });
});

describe('probeBackendTls — facts from a real handshake', () => {
  it('https, chain valid for the expected name (given CA) → speaks TLS, chain valid, not plain; issuer + expiry', async () => {
    const r = await probeBackendTls({ host: ip!, port: tlsPort, expectedName: 'app.test', ca: pem('ca.crt') });
    expect(r).toMatchObject({ reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'app.test', issuer: 'Probe Test CA', verifyError: null });
    expect(new Date(r.notAfter!).getTime()).toBeGreaterThan(Date.now());
    expect(r.sans).toEqual(['app.test']);
  });
  it('the same certificate against the PUBLIC roots → speaks TLS, chain NOT valid, with the reason', async () => {
    const r = await probeBackendTls({ host: ip!, port: tlsPort, expectedName: 'app.test' });
    expect(r).toMatchObject({ reachable: true, speaksTls: true, chainValid: false });
    expect(r.verifyError).toMatch(/ISSUER|SELF_SIGNED|unable/i);
  });
  it('reached by IP, the name defaulting to that IP (what Traefik verifies today) → chain not valid for it', async () => {
    const r = await probeBackendTls({ host: ip!, port: tlsPort, ca: pem('ca.crt') });
    expect(r).toMatchObject({ speaksTls: true, chainValid: false, expectedName: ip });
    expect(r.verifyError).toMatch(/ALTNAME|IP/i);
  });
  it('plain HTTP only → no TLS, answers in clear', async () => {
    expect(await probeBackendTls({ host: ip!, port: httpPort })).toMatchObject({ reachable: true, speaksTls: false, chainValid: null, answersClear: true });
  });
  it('nothing listening → unreachable, a clean result (no exception), no fact invented', async () => {
    const r = await probeBackendTls({ host: ip!, port: closedPort, timeoutMs: 2000 });
    expect(r).toMatchObject({ reachable: false, speaksTls: false, chainValid: null, answersClear: false });
    expect(r.error).toMatch(/ECONNREFUSED/);
  });
  it('the SSRF guard refuses loopback and the cloud metadata address — nothing is dialled', async () => {
    for (const host of ['127.0.0.1', '169.254.169.254', 'localhost']) {
      expect(await probeBackendTls({ host, port: tlsPort })).toMatchObject({ reachable: false, error: expect.stringMatching(/SSRF guard/) });
    }
  });
  it('a TLS server complaining about plain HTTP (nginx 400 / 497) is not « answers in clear »', () => {
    expect(isPlainAnswer('HTTP/1.1 200 OK\r\n')).toBe(true);
    expect(isPlainAnswer('HTTP/1.1 301 Moved\r\n')).toBe(true);
    expect(isPlainAnswer('HTTP/1.1 400 Bad Request\r\n')).toBe(false);
    expect(isPlainAnswer('HTTP/1.1 497 HTTP to HTTPS\r\n')).toBe(false);
    expect(isPlainAnswer('\x15\x03\x03')).toBe(false);
  });
});

describe('junction probes — persisted facts, point-in-time, bounded', () => {
  const NOW = new Date('2026-10-15T12:00:00Z');
  const fact = { reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'app.test', issuer: 'CA', notAfter: '2027-01-01T00:00:00.000Z', sans: [], verifyError: null, error: null };
  beforeEach(() => { db.updates = []; db.junctions = [{ id: 'j1', port: 443, tlsProbeAttemptAt: null, backend: { host: 'app.test' } }]; });

  it('a reached backend → every fact written with its date', async () => {
    await probeServiceJunctions('s1', {}, { probe: async () => fact, now: () => NOW });
    expect(db.updates).toEqual([{ id: 'j1', tlsProbedAt: NOW, tlsProbeAttemptAt: NOW, tlsSpeaks: true, tlsChainValid: true, tlsAnswersClear: false, tlsProbeName: 'app.test', tlsIssuer: 'CA', tlsNotAfter: new Date('2027-01-01T00:00:00Z'), tlsVerifyError: null, tlsProbeError: null, tlsSans: [] }]); // brique 3: the SANs feed the serverName suggestions
  });
  it('a failed probe records only the attempt and its error — the last facts stay (an outage is not a posture)', () => {
    const u = probeUpdate({ ...fact, reachable: false, speaksTls: false, chainValid: null, error: 'connect ECONNREFUSED' }, NOW);
    expect(u).toEqual({ tlsProbeAttemptAt: NOW, tlsProbeError: 'connect ECONNREFUSED' });
  });
  it('attempted less than the debounce ago → skipped; forced (re-probe button) → probed', async () => {
    db.junctions[0].tlsProbeAttemptAt = new Date(NOW.getTime() - DEBOUNCE_MS / 2);
    const probe = jest.fn(async () => fact);
    expect(await probeServiceJunctions('s1', {}, { probe, now: () => NOW })).toBe(0);
    expect(await probeServiceJunctions('s1', { force: true }, { probe, now: () => NOW })).toBe(1);
    expect(probe).toHaveBeenCalledWith({ host: 'app.test', port: 443, expectedName: undefined, ca: undefined }); // no strict verification: host + public roots
  });
  it('bounded: at most 10 junctions per run', async () => {
    db.junctions = Array.from({ length: 14 }, (_, i) => ({ id: `j${i}`, port: 443, tlsProbeAttemptAt: null, backend: { host: 'app.test' } }));
    expect(await probeServiceJunctions('s1', {}, { probe: async () => fact, now: () => NOW })).toBe(10);
  });
});

describe('scheduled sweep (brique 2-bis) — stale only, bounded, never hammering', () => {
  const NOW = new Date('2026-10-15T12:00:00Z');
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const DAY = 86_400_000;
  const fact = { reachable: true, speaksTls: false, chainValid: null, answersClear: true, expectedName: 'h', issuer: null, notAfter: null, sans: [], verifyError: null, error: null };
  beforeEach(() => { db.updates = []; });

  it('due: never probed, or going stale within a day; not when fresh; not when attempted in the last RETRY_MS', () => {
    expect(dueForSweep({ tlsProbedAt: null, tlsProbeAttemptAt: null }, 7, NOW)).toBe(true);
    expect(dueForSweep({ tlsProbedAt: ago(6 * DAY + 1), tlsProbeAttemptAt: ago(6 * DAY + 1) }, 7, NOW)).toBe(true);
    expect(dueForSweep({ tlsProbedAt: ago(2 * DAY), tlsProbeAttemptAt: ago(2 * DAY) }, 7, NOW)).toBe(false);
    expect(dueForSweep({ tlsProbedAt: null, tlsProbeAttemptAt: ago(RETRY_MS / 2) }, 7, NOW)).toBe(false); // unreachable: resting
    expect(dueForSweep({ tlsProbedAt: ago(30 * DAY), tlsProbeAttemptAt: ago(RETRY_MS + 1) }, 7, NOW)).toBe(true);
    expect(dueForSweep({ tlsProbedAt: ago(2 * DAY), tlsProbeAttemptAt: ago(2 * DAY) }, 2, NOW)).toBe(true); // freshness is configurable
  });
  it('probes only the due junctions, at most MAX_PER_SWEEP per run', async () => {
    db.junctions = [
      ...Array.from({ length: 60 }, (_, i) => ({ id: `new${i}`, port: 80, tlsProbedAt: null, tlsProbeAttemptAt: null, backend: { host: 'h' } })),
      { id: 'fresh', port: 80, tlsProbedAt: ago(DAY), tlsProbeAttemptAt: ago(DAY), backend: { host: 'h' } },
    ];
    const probe = jest.fn(async () => fact);
    expect(await runBackendProbeSweep(7, { probe, now: () => NOW })).toBe(MAX_PER_SWEEP);
    expect(probe).toHaveBeenCalledTimes(MAX_PER_SWEEP);
    expect(db.updates.map((u) => u.id)).not.toContain('fresh');
  });
});

describe('brique 3 — the probe verifies what Traefik verifies', () => {
  it('a junction with a strict server name + anchor is probed with THAT name and THAT anchor', async () => {
    db.updates = []; db.junctions = [{ id: 'j1', port: 8443, tlsProbeAttemptAt: null, verifyServerName: 'nas.internal', verifyAnchor: { pem: 'PEM' }, backend: { host: '10.0.0.5' } }];
    const probe = jest.fn(async () => ({ reachable: true, speaksTls: true, chainValid: true, answersClear: false, expectedName: 'nas.internal', issuer: 'CA', notAfter: null, sans: ['nas.internal'], verifyError: null, error: null }));
    await probeServiceJunctions('s1', {}, { probe, now: () => new Date('2026-10-15T12:00:00Z') });
    expect(probe).toHaveBeenCalledWith({ host: '10.0.0.5', port: 8443, expectedName: 'nas.internal', ca: 'PEM' });
    expect(db.updates[0]).toMatchObject({ tlsChainValid: true, tlsProbeName: 'nas.internal', tlsSans: ['nas.internal'] });
  });
});
