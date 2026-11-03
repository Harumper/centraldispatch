// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Étape 5 — standby hosts, REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise), the real
 * agent port: a standby needs one-machine HA first; its agent gets the mirror manifest of ITS Master
 * and may fetch exactly those files; a path outside the closed list or the manifest is refused; mirror-status
 * records the digest. Retrait de l'agent (lot 3): a backend's identity can no longer enroll nor open the
 * channel (the port serves standby hosts only); a standby rotates its certificate over the channel.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { webcrypto } from 'node:crypto';
import { request as httpsRequest, type Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import { X509Certificate } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import * as x509 from '@peculiar/x509';
import WebSocket from 'ws';
import { describeRealDb } from '../helpers/realDb.js';

jest.setTimeout(30_000); // two full registrations (key generation + signing) under a loaded suite
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `sb${Date.now()}`;
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-standby-db-'));
const MASTER = `traefik-${T}`;

async function keyAndCsr() {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: 'CN=standby', keys: keys as never, signingAlgorithm: ALG });
  const der = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64');
  return { csr: csr.toString('pem'), keyPem: `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n` };
}

describeRealDb('étape 5 — standby hosts mirror their Master only (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let server: HttpsServer;
  let port: number;
  let caPem: string;
  let masterId: string;
  const standby: { cert?: string; key?: string; consumerId?: string } = {};
  let savedSettings: Record<string, unknown> | null = null;

  const post = (body: object) => new Promise<{ status: number; body: Record<string, string> }>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: '/register', method: 'POST', ca: caPem, servername: 'localhost', headers: { 'content-type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: d ? JSON.parse(d) : {} }));
    });
    req.on('error', reject); req.end(JSON.stringify(body));
  });
  const open = (cert?: string, key?: string) => new Promise<{ ws: WebSocket; frames: Array<Record<string, unknown>> }>((resolve, reject) => {
    const frames: Array<Record<string, unknown>> = [];
    const ws = new WebSocket(`wss://127.0.0.1:${port}/ws`, { ca: caPem, cert, key, servername: 'localhost' });
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, frames })); ws.on('unexpected-response', () => reject(new Error('refused'))); ws.on('error', reject);
  });
  const frame = async (frames: Array<Record<string, unknown>>, pred: (f: Record<string, unknown>) => boolean) => {
    for (let i = 0; i < 250; i++) { const f = frames.find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 20)); }
    return undefined;
  };
  const request = async (ws: WebSocket, frames: Array<Record<string, unknown>>, msg: Record<string, unknown>) => {
    const id = Math.random().toString(36).slice(2);
    ws.send(JSON.stringify({ ...msg, id }));
    return frame(frames, (f) => f.id === id);
  };
  const enroll = async (consumerId: string, nonce: string) => {
    const { csr, keyPem } = await keyAndCsr();
    const r = await post({ token: nonce, csr });
    expect(r.status).toBe(200);
    return { cert: r.body.certPem, key: keyPem, consumerId };
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.AGENT_SERVER_NAMES = 'localhost';
    process.env.TRAEFIK_CONFIG_PATH = path.join(base, 'instances');
    process.env.CERTS_DIR = path.join(base, 'certs');
    fs.mkdirSync(path.join(base, 'instances', MASTER, 'dynamic'), { recursive: true });
    fs.mkdirSync(path.join(base, 'certs', 'cd'), { recursive: true });
    fs.writeFileSync(path.join(base, 'instances', MASTER, 'traefik.yml'), 'static');
    fs.writeFileSync(path.join(base, 'instances', MASTER, 'dynamic', 'generated.yml'), 'routers');
    fs.writeFileSync(path.join(base, 'certs', 'cd', 'shop-abc.key'), 'MASTER-KEY');
    prisma = (await import('../../src/config/database.js')).default;
    masterId = (await prisma.traefikInstance.create({ data: { name: T, containerName: MASTER, role: 'MASTER', httpPort: 1, httpsPort: 2 } })).id;
    savedSettings = await prisma.appSettings.findUnique({ where: { id: 'default' }, select: { masterTlsSource: true, masterReplicas: true, masterEdgeSubnet: true } });
    server = await (await import('../../src/ee/agent/agentServer.js')).startAgentServer(0);
    port = (server.address() as AddressInfo).port;
  }, 180_000);
  afterAll(async () => { // lot C5: the shared-database lock is released by describeRealDb, after this cleanup
    server?.close();
    fs.rmSync(base, { recursive: true, force: true });
    if (!prisma) return;
    if (savedSettings) await prisma.appSettings.update({ where: { id: 'default' }, data: savedSettings });
    await prisma.certConsumer.deleteMany({ where: { OR: [{ name: { startsWith: `standby:${T}` } }, { name: { startsWith: `agent:${T}` } }] } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.traefikInstance.deleteMany({ where: { id: masterId } });
    await prisma.$disconnect();
  });

  it('a standby host needs one-machine HA first, then it gets a one-time agent registration', async () => {
    const { addStandby } = await import('../../src/ee/masterHa/standby/standbyService.js');
    await prisma.appSettings.upsert({ where: { id: 'default' }, update: { masterTlsSource: 'TRAEFIK_ACME', masterReplicas: 1, masterEdgeSubnet: null }, create: { id: 'default', masterTlsSource: 'TRAEFIK_ACME' } });
    await expect(addStandby({ masterId, name: `${T}-b` })).rejects.toThrow(/one-machine HA/);
    await prisma.appSettings.update({ where: { id: 'default' }, data: { masterTlsSource: 'CD_FILES', masterReplicas: 2, masterEdgeSubnet: '172.30.9.0/24' } });
    const r = await addStandby({ masterId, name: `${T}-b` });
    caPem = r.registration.caPem;
    Object.assign(standby, await enroll(r.registration.consumerId, r.registration.nonce));
  });

  it('the standby receives ITS Master manifest and fetches exactly those files', async () => {
    const { ws, frames } = await open(standby.cert, standby.key);
    const { syncStandbyHosts } = await import('../../src/ee/masterHa/standby/standbyService.js');
    await frame(frames, (f) => f.type === 'config');
    expect(await syncStandbyHosts()).toBeGreaterThanOrEqual(1);
    const manifest = await frame(frames, (f) => f.type === 'mirror') as { root: string; digest: string; files: Array<{ path: string; mode: number }> };
    expect(manifest.root).toBe(MASTER);
    expect(manifest.files.map((f) => f.path)).toEqual(['traefik.yml', 'dynamic/generated.yml', 'certs/cd/shop-abc.key']);
    const got = await request(ws, frames, { type: 'mirror-fetch', root: MASTER, paths: ['certs/cd/shop-abc.key'] }) as { ok: boolean; files: Array<{ path: string; content: string }> };
    expect(got.ok).toBe(true);
    expect(Buffer.from(got.files[0].content, 'base64').toString()).toBe('MASTER-KEY');
    expect(await request(ws, frames, { type: 'mirror-fetch', root: MASTER, paths: ['../../etc/passwd'] })).toMatchObject({ ok: false, error: 'invalid paths' });
    expect(await request(ws, frames, { type: 'mirror-fetch', root: MASTER, paths: ['dynamic/ghost.yml'] })).toMatchObject({ ok: false, error: expect.stringMatching(/not in the data plane/) });
    expect(await request(ws, frames, { type: 'mirror-status', root: MASTER, ok: true, digest: manifest.digest })).toMatchObject({ ok: true });
    expect((await prisma.haStandbyHost.findUniqueOrThrow({ where: { consumerId: standby.consumerId } })).lastDigest).toBe(manifest.digest);
    frames.length = 0;
    await syncStandbyHosts();
    await new Promise((r) => setTimeout(r, 200));
    expect(frames.some((f) => f.type === 'mirror')).toBe(false); // in sync: nothing re-sent
    ws.close();
  });

  it("lot 3: a backend's former agent identity enrolls no more — its nonce refused like any other", async () => {
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } });
    const former = await prisma.certConsumer.create({ data: { name: `agent:${T}-web`, tokenHash: 'x', backendId: backend.id } });
    const minted = await (await import('../../src/ee/agent/registrationService.js')).mintFor(former.id);
    expect((await post({ token: minted.nonce, csr: (await keyAndCsr()).csr })).status).toBe(403);
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: former.id } })).agentFingerprint).toBeNull();
  });

  it('rotation over the channel: refused from the previous certificate; the new one used → the old one never opens again', async () => {
    const a = await open(standby.cert, standby.key);
    const next = await keyAndCsr();
    const rotated = await request(a.ws, a.frames, { type: 'rotate', csr: next.csr }) as { ok: boolean; certPem: string };
    expect(rotated.ok).toBe(true);
    expect(new X509Certificate(rotated.certPem).verify(new X509Certificate(caPem).publicKey)).toBe(true);
    a.ws.close();
    const overlap = await open(standby.cert, standby.key); // the answer could have been lost: the previous one still opens…
    expect(await request(overlap.ws, overlap.frames, { type: 'rotate', csr: (await keyAndCsr()).csr })).toMatchObject({ ok: false, error: expect.stringMatching(/current client certificate only/) }); // …but cannot rotate
    overlap.ws.close();
    (await open(rotated.certPem, next.keyPem)).ws.close(); // the new one is used → the previous one is retired
    await expect(open(standby.cert, standby.key)).rejects.toThrow('refused');
    Object.assign(standby, { cert: rotated.certPem, key: next.keyPem });
  });

  it('lot C4: removing a standby host cuts its live channel and purges the identities interrupted additions left behind', async () => {
    const { ws } = await open(standby.cert, standby.key);
    const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));
    const orphan = await prisma.certConsumer.create({ data: { name: `standby:${T}-orphan`, tokenHash: 'x' } });
    const { removeStandby } = await import('../../src/ee/masterHa/standby/standbyService.js');
    expect((await removeStandby(`${T}-b`)).purged).toBeGreaterThanOrEqual(1);
    expect(await closed).toBe(4001);
    expect(await prisma.certConsumer.findUnique({ where: { id: orphan.id } })).toBeNull();
    expect(await prisma.certConsumer.findUnique({ where: { id: standby.consumerId! } })).toBeNull();
    expect(await prisma.haStandbyHost.findUnique({ where: { consumerId: standby.consumerId! } })).toBeNull();
  });
});
