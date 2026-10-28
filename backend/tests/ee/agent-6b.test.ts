// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6b) — REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise), the
 * real agent port on an ephemeral port:
 *  - rotation: the agent gets a new certificate over the channel; the certificate of the requesting
 *    connection keeps opening the channel (overlap) until the new one is used, then it is refused;
 *    a revoked agent has no channel, so no rotation;
 *  - CENTRAL push: certificate + key pushed on connect, not again once the agent reported holding it;
 *  - releases: only a release signed by the release key is listed and served, to an authenticated
 *    agent only; an update-status from the agent is recorded.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { webcrypto, generateKeyPairSync, sign as edSign, createHash, X509Certificate } from 'node:crypto';
import { request as httpsRequest, type Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as x509 from '@peculiar/x509';
import WebSocket from 'ws';
import { describeRealDb } from '../helpers/realDb.js';
import { openSeal } from './helpers/openSeal.js';
import type { Sealed } from '../../src/ee/agent/agentSeal.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `a6b${Date.now()}`;
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const pem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`;

async function keyAndCsr() {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: 'CN=web-1', keys: keys as never, signingAlgorithm: ALG });
  return { csr: csr.toString('pem'), keyPem: pem('PRIVATE KEY', await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)) };
}
/** A self-signed server certificate + key for names (what the socle would have stored). */
async function servingPair(names: string[]) {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const cert = await x509.X509CertificateGenerator.createSelfSigned({ serialNumber: '0a', name: `CN=${names[0]}`, notBefore: new Date(Date.now() - 1000), notAfter: new Date(Date.now() + 60 * 86_400_000), keys: keys as never, signingAlgorithm: ALG, extensions: [new x509.SubjectAlternativeNameExtension(names.map((value) => ({ type: 'dns' as const, value })))] });
  return { certPem: cert.toString('pem'), keyPem: pem('PRIVATE KEY', await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)) };
}

describeRealDb('backend cert agent 6b — rotation, central push, releases (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let server: HttpsServer;
  let port: number;
  let caPem: string;
  let consumerId: string;
  const creds: { cert?: string; key?: string } = {};
  const releases = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-releases-'));

  const post = (p: string, body: object) => new Promise<{ status: number; body: Record<string, string> }>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: p, method: 'POST', ca: caPem, servername: 'localhost', headers: { 'content-type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: d ? JSON.parse(d) : {} }));
    });
    req.on('error', reject); req.end(JSON.stringify(body));
  });
  const get = (p: string, cert?: string, key?: string) => new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: p, ca: caPem, servername: 'localhost', cert, key }, (res) => {
      const chunks: Buffer[] = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.end();
  });
  const open = (cert?: string, key?: string) => new Promise<{ ws?: WebSocket; status?: number; frames: Array<Record<string, unknown>> }>((resolve) => {
    const frames: Array<Record<string, unknown>> = [];
    const ws = new WebSocket(`wss://127.0.0.1:${port}/ws`, { ca: caPem, cert, key, servername: 'localhost' });
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, frames }));
    ws.on('unexpected-response', (_q, res) => resolve({ status: res.statusCode, frames }));
    ws.on('error', () => resolve({ status: -1, frames }));
  });
  const request = (ws: WebSocket, frames: Array<Record<string, unknown>>, msg: Record<string, unknown>) => new Promise<Record<string, unknown>>((resolve) => {
    const id = Math.random().toString(36).slice(2);
    ws.send(JSON.stringify({ ...msg, id }));
    const t = setInterval(() => { const r = frames.find((f) => f.id === id); if (r) { clearInterval(t); resolve(r); } }, 20);
  });
  /** Wait (≤ 5 s) for a frame matching pred — the suite may run under load. */
  const frame = async (frames: Array<Record<string, unknown>>, pred: (f: Record<string, unknown>) => boolean) => {
    for (let i = 0; i < 250; i++) { const f = frames.find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 20)); }
    return undefined;
  };
  const settle = () => new Promise((r) => setTimeout(r, 400));

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.AGENT_SERVER_NAMES = 'localhost';
    process.env.AGENT_RELEASES_DIR = releases;
    prisma = (await import('../../src/config/database.js')).default;
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } });
    const domain = await prisma.domain.create({ data: { name: `${T}-mine.example.com` } });
    server = await (await import('../../src/ee/agent/agentServer.js')).startAgentServer(0);
    port = (server.address() as AddressInfo).port;
    const minted = await (await import('../../src/ee/agent/registrationService.js')).mint(backend.id);
    caPem = minted.caPem; consumerId = minted.consumerId;
    const { csr, keyPem } = await keyAndCsr();
    const reg = await post('/register', { token: minted.nonce, csr });
    Object.assign(creds, { cert: reg.body.certPem, key: keyPem });
    await prisma.certConsumerDomain.create({ data: { consumerId, domainId: domain.id } });
  }, 30_000);
  afterAll(async () => {
    server?.close();
    fs.rmSync(releases, { recursive: true, force: true });
    if (!prisma) return;
    await prisma.issuedCertificate.deleteMany({ where: { consumerId } });
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: `agent:${T}` } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('rotation: new certificate over the channel; the old one still opens the channel until the new one is used, then never', async () => {
    const { ws, frames } = await open(creds.cert, creds.key);
    const next = await keyAndCsr();
    const res = await request(ws!, frames, { type: 'rotate', csr: next.csr });
    expect(res).toMatchObject({ ok: true });
    const newCert = res.certPem as string;
    expect(new X509Certificate(newCert).verify(new X509Certificate(caPem).publicKey)).toBe(true);
    ws!.close();
    const overlap = await open(creds.cert, creds.key); // the response could have been lost: the old one still works
    expect(overlap.ws).toBeDefined(); overlap.ws!.close();
    const fresh = await open(newCert, next.keyPem); // the new one is used → the old one is retired
    expect(fresh.ws).toBeDefined(); fresh.ws!.close();
    expect((await open(creds.cert, creds.key)).status).toBe(401);
    Object.assign(creds, { cert: newCert, key: next.keyPem });
  });

  it('CENTRAL push: certificate + key on connect; not pushed again once the agent holds it', async () => {
    const { createDeployment } = await import('../../src/ee/agent/deploymentService.js');
    const { saveIssued } = await import('../../src/services/certSocle/certStore.js');
    const { acmeDirectory } = await import('../../src/services/certSocle/certDirectory.js');
    const names = [`app.${T}-mine.example.com`];
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: consumerId }, select: { custody: true } })).custody).toBe('CENTRAL'); // from its registration
    const dep = await createDeployment(consumerId, { names, certPath: '/certs/app.crt', keyPath: '/certs/app.key', reloadKind: 'NONE' });
    expect(dep.custody).toBe('CENTRAL');
    const pair = await servingPair(names);
    const row = await saveIssued({ names, directory: acmeDirectory(), challenge: 'DNS01', custody: 'CENTRAL', certificate: pair.certPem, privateKey: pair.keyPem, consumerId });
    const first = await open(creds.cert, creds.key);
    expect(await frame(first.frames, (f) => f.type === 'config')).toMatchObject({ deployments: [expect.objectContaining({ id: dep.id, custody: 'CENTRAL' })] });
    const pushed = await frame(first.frames, (f) => f.type === 'certificate');
    expect(pushed).toMatchObject({ deploymentId: dep.id, certPem: pair.certPem, fingerprint: row.fingerprint });
    // lot E1: the key is SEALED to this agent's connection key — never in clear in the frame
    expect(pushed).not.toHaveProperty('keyPem');
    expect(JSON.stringify(pushed)).not.toContain(pair.keyPem.split('\n')[1]);
    expect(openSeal(creds.key, pushed!.sealed as Sealed, { agentId: consumerId, deploymentId: dep.id, fingerprint: row.fingerprint })).toBe(pair.keyPem);
    expect(await request(first.ws!, first.frames, { type: 'status', deploymentId: dep.id, ok: true, fingerprint: row.fingerprint, notAfter: new Date().toISOString() })).toMatchObject({ ok: true });
    first.ws!.close();
    const second = await open(creds.cert, creds.key);
    await frame(second.frames, (f) => f.type === 'config');
    await settle(); // a push would follow the config at once
    expect(second.frames.some((f) => f.type === 'certificate')).toBe(false);
    second.ws!.close();
  });

  it('releases: only a release signed by the release key is listed and served, to an authenticated agent only', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    process.env.AGENT_RELEASE_PUBKEY = publicKey.export({ format: 'der', type: 'spki' }).subarray(12).toString('base64');
    const write = (version: string, bin: string, signer = privateKey, digestOf = bin) => {
      const dir = path.join(releases, version, 'linux-amd64'); fs.mkdirSync(dir, { recursive: true });
      const manifest = Buffer.from(JSON.stringify({ version, platform: 'linux-amd64', sha256: createHash('sha256').update(digestOf).digest('hex') }));
      fs.writeFileSync(path.join(dir, 'cd-agent'), bin); fs.writeFileSync(path.join(dir, 'manifest.json'), manifest);
      fs.writeFileSync(path.join(dir, 'manifest.sig'), edSign(null, manifest, signer).toString('base64'));
    };
    write('0.2.0', 'good binary');
    write('0.3.0', 'evil binary', generateKeyPairSync('ed25519').privateKey); // another key
    write('0.4.0', 'swapped binary', privateKey, 'what was signed'); // digest mismatch
    const { listReleases } = await import('../../src/ee/agent/releases.js');
    expect((await listReleases()).map((r) => r.version)).toEqual(['0.2.0']);
    expect((await get('/releases/0.2.0/linux-amd64/cd-agent')).status).toBe(401);
    const ok = await get('/releases/0.2.0/linux-amd64/cd-agent', creds.cert, creds.key);
    expect([ok.status, ok.body.toString()]).toEqual([200, 'good binary']);
    expect((await get('/releases/0.3.0/linux-amd64/cd-agent', creds.cert, creds.key)).status).toBe(404);
    await prisma.certConsumer.update({ where: { id: consumerId }, data: { agentTargetVersion: '0.2.0' } });
    const { ws, frames } = await open(creds.cert, creds.key);
    await request(ws!, frames, { type: 'update-status', ok: false, version: '0.2.0', error: 'remote updates are not allowed on this machine' });
    const after = await prisma.certConsumer.findUniqueOrThrow({ where: { id: consumerId } });
    expect([after.agentUpdateError, after.agentTargetVersion]).toEqual([expect.stringMatching(/not allowed/), null]); // over: shown as an error, no longer pending
    ws!.close();
  });

  it('a revoked agent has no channel — hence no rotation', async () => {
    await prisma.certConsumer.update({ where: { id: consumerId }, data: { revokedAt: new Date() } });
    expect((await open(creds.cert, creds.key)).status).toBe(401);
  });
});
