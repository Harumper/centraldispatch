// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot C3-séc — the backend agent made safe to enable, REAL database (DELEGATION_DB_URL; skipped otherwise):
 *  - every frame re-checks the connection's certificate: after a rotation is used, or a re-registration,
 *    an old certificate's live channel is cut; a rotation is refused from the previous certificate;
 *  - the channel carries no broker request any more (agents are CENTRAL only) — delegation on or off;
 *  - an agent's CENTRAL key is its own row: never materialized for the Master, never shared, and a
 *    narrowed perimeter stops the push;
 *  - the generic consumer routes: rotate never lifts a revocation; revoke cuts the live channel.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { webcrypto } from 'node:crypto';
import { request as httpsRequest, type Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import * as x509 from '@peculiar/x509';
import WebSocket from 'ws';
import express from 'express';
import supertest from 'supertest';
import { describeRealDb } from '../helpers/realDb.js';
import { openSeal } from './helpers/openSeal.js';
import type { Sealed } from '../../src/ee/agent/agentSeal.js';

jest.unstable_mockModule('../../src/middleware/roleAuth.js', () => ({ requirePermission: () => (_q: unknown, _s: unknown, next: () => void) => next(), accessFor: async () => ({ role: 'ADMIN', status: 'ACTIVE' }) }));
const dbUrl = process.env.DELEGATION_DB_URL;
const T = `c3${Date.now()}`;
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const pem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`;
async function keyAndCsr() {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: 'CN=web-1', keys: keys as never, signingAlgorithm: ALG });
  return { csr: csr.toString('pem'), keyPem: pem('PRIVATE KEY', await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)) };
}
type Frames = Array<Record<string, unknown>>;

describeRealDb('backend agent C3-séc (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let server: HttpsServer; let port: number; let caPem: string; let consumerId: string; let backendId: string; let domainId: string;
  const creds: { cert?: string; key?: string } = {};
  const post = (p: string, body: object) => new Promise<{ status: number; body: Record<string, string> }>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: p, method: 'POST', ca: caPem, servername: 'localhost', headers: { 'content-type': 'application/json' } }, (res) => {
      let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, body: d ? JSON.parse(d) : {} }));
    });
    req.on('error', reject); req.end(JSON.stringify(body));
  });
  const open = (cert?: string, key?: string) => new Promise<{ ws?: WebSocket; status?: number; frames: Frames; closed: Promise<number> }>((resolve) => {
    const frames: Frames = [];
    const ws = new WebSocket(`wss://127.0.0.1:${port}/ws`, { ca: caPem, cert, key, servername: 'localhost' });
    const closed = new Promise<number>((r) => ws.on('close', (code) => r(code)));
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, frames, closed }));
    ws.on('unexpected-response', (_q, res) => resolve({ status: res.statusCode, frames, closed }));
    ws.on('error', () => resolve({ status: -1, frames, closed }));
  });
  const request = (ws: WebSocket, frames: Frames, msg: Record<string, unknown>) => new Promise<Record<string, unknown>>((resolve) => {
    const id = Math.random().toString(36).slice(2);
    ws.send(JSON.stringify({ ...msg, id }));
    const t = setInterval(() => { const r = frames.find((f) => f.id === id); if (r) { clearInterval(t); resolve(r); } }, 20);
  });
  const getWith = (p: string, cert: string, key: string) => new Promise<number>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: p, ca: caPem, servername: 'localhost', cert, key }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
    req.on('error', reject); req.end();
  });
  const register = async () => {
    const minted = await (await import('../../src/ee/agent/registrationService.js')).mint(backendId);
    caPem = minted.caPem; consumerId = minted.consumerId;
    const { csr, keyPem } = await keyAndCsr();
    return { cert: (await post('/register', { token: minted.nonce, csr })).body.certPem, key: keyPem };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl; process.env.AGENT_SERVER_NAMES = 'localhost';
    prisma = (await import('../../src/config/database.js')).default;
    backendId = (await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } })).id;
    domainId = (await prisma.domain.create({ data: { name: `${T}-mine.example.com` } })).id;
    server = await (await import('../../src/ee/agent/agentServer.js')).startAgentServer(0);
    port = (server.address() as AddressInfo).port;
    Object.assign(creds, await register());
    await prisma.certConsumerDomain.create({ data: { consumerId, domainId } });
  }, 30_000);
  afterAll(async () => {
    server?.close();
    if (!prisma) return;
    await prisma.issuedCertificate.deleteMany({ where: { nameKey: { contains: T } } });
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: `agent:${T}` } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.$disconnect();
  });

  it('rotation: refused from the previous certificate; once the new one is used, the old live channel is CUT at its next frame', async () => {
    const a = await open(creds.cert, creds.key);
    const next = await keyAndCsr();
    const rotated = await request(a.ws!, a.frames, { type: 'rotate', csr: next.csr });
    expect(rotated).toMatchObject({ ok: true });
    const overlap = await open(creds.cert, creds.key); // the previous certificate still opens (overlap; it replaces `a`) …
    expect(await request(overlap.ws!, overlap.frames, { type: 'rotate', csr: (await keyAndCsr()).csr })).toMatchObject({ ok: false, error: expect.stringMatching(/current client certificate only/) }); // … but cannot rotate
    expect(await getWith('/releases/9.9.9/linux-amd64/cd-agent', rotated.certPem as string, next.keyPem)).toBe(404); // the new certificate is USED (no channel): the previous one is retired
    overlap.ws!.send(JSON.stringify({ type: 'ping' }));
    expect(await overlap.closed).toBe(4001); // lot C3: the live channel of the retired certificate is cut at its next frame
    expect((await open(creds.cert, creds.key)).status).toBe(401);
    Object.assign(creds, { cert: rotated.certPem, key: next.keyPem });
  });
  it('re-registration: the former certificate is refused and its live channel cut; no rotation-overlap certificate survives', async () => {
    const live = await open(creds.cert, creds.key);
    Object.assign(creds, await register());
    expect(await live.closed).toBeGreaterThanOrEqual(4000);
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: consumerId } })).agentPrevFingerprint).toBeNull();
    expect((await open(creds.cert, creds.key)).ws).toBeDefined();
  });
  it('agents are CENTRAL only: the channel carries no broker request (present / cleanup / report) — even with delegation on', async () => {
    process.env.DELEGATION_ENABLED = 'true';
    try {
      const c = await open(creds.cert, creds.key);
      for (const type of ['present', 'cleanup', 'report']) {
        expect(await request(c.ws!, c.frames, { type, domain: `${T}-mine.example.com`, keyAuth: `${'t'.repeat(20)}.${'p'.repeat(20)}`, certPem: 'x' })).toMatchObject({ ok: false, error: 'unknown request' });
      }
      c.ws!.close();
    } finally { delete process.env.DELEGATION_ENABLED; }
  });
  it('an agent\'s CENTRAL key is its own row: never materialized for the Master, never shared; a narrowed perimeter stops the push', async () => {
    const { saveIssued } = await import('../../src/services/certSocle/certStore.js');
    const { servedRows } = await import('../../src/services/certSocle/master/certFiles.js');
    const { acmeDirectory } = await import('../../src/services/certSocle/certDirectory.js');
    const { testRoot, testLeaf } = await import('../helpers/testChain.js');
    const names = [`app.${T}-mine.example.com`];
    const root = await testRoot(); const leafCd = await testLeaf(root, names); const leafAgent = await testLeaf(root, names);
    const cd = await saveIssued({ names, directory: acmeDirectory(), challenge: 'DNS01', custody: 'CENTRAL', certificate: leafCd.pem, privateKey: 'CD-KEY' });
    const agent = await saveIssued({ names, directory: acmeDirectory(), challenge: 'DNS01', custody: 'CENTRAL', certificate: leafAgent.pem, privateKey: 'AGENT-KEY', consumerId });
    expect(cd.id).not.toBe(agent.id); // two rows for the same names: never shared
    const served = (await servedRows()).filter((r) => r.nameKey.includes(T));
    expect(served.map((r) => r.id)).toEqual([cd.id]); // the Master (and its standby hosts) never get the agent's key
    const { pushCertificates } = await import('../../src/ee/agent/centralService.js');
    const { createDeployment } = await import('../../src/ee/agent/deploymentService.js');
    const dep = await createDeployment(consumerId, { names, certPath: '/certs/app.crt', keyPath: '/certs/app.key', reloadKind: 'NONE' });
    const c = await open(creds.cert, creds.key);
    const pushedFrame = await new Promise<Record<string, unknown> | undefined>((r) => { const t = setInterval(() => { const f = c.frames.find((x) => x.type === 'certificate'); if (f) { clearInterval(t); r(f); } }, 20); setTimeout(() => { clearInterval(t); r(undefined); }, 5000); });
    expect(pushedFrame).toMatchObject({ deploymentId: dep.id }); // its own key, not CD's — sealed to it (lot E1)
    expect(pushedFrame).not.toHaveProperty('keyPem');
    expect(openSeal(creds.key, pushedFrame!.sealed as Sealed, { agentId: consumerId, deploymentId: dep.id, fingerprint: pushedFrame!.fingerprint as string })).toBe('AGENT-KEY');
    await prisma.certConsumerDomain.deleteMany({ where: { consumerId } }); // the perimeter narrowed
    expect(await pushCertificates(consumerId)).toBe(0);
    expect((await prisma.agentDeployment.findUniqueOrThrow({ where: { id: dep.id } })).lastError).toMatch(/outside the agent's perimeter/);
    c.ws!.close();
  });
  it('generic routes: rotate never lifts a revocation (409); revoke cuts the live channel', async () => {
    const app = express(); app.use(express.json());
    app.use('/api/delegation', (await import('../../src/ee/delegation/certBroker/consumerAdminRoutes.js')).default);
    const live = await open(creds.cert, creds.key);
    expect((await supertest(app).post(`/api/delegation/cert-consumers/${consumerId}/revoke`)).status).toBe(200);
    expect(await live.closed).toBe(4001);
    expect((await supertest(app).post(`/api/delegation/cert-consumers/${consumerId}/rotate`)).status).toBe(409);
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: consumerId } })).revokedAt).not.toBeNull();
    expect((await open(creds.cert, creds.key)).status).toBe(401);
  });
});

describe('lot C3 — /api/agent/services/:id is behind an access check', () => {
  it('the route carries a permission middleware before its handler', async () => {
    const router = (await import('../../src/ee/agent/agentOpsRoutes.js')).default as unknown as { stack: Array<{ route?: { path: string; stack: unknown[] } }> };
    const layer = router.stack.find((l) => l.route?.path === '/services/:serviceId');
    expect(layer?.route?.stack.length).toBe(2);
  });
});

describe('lot C3 — a channel lives no longer than its certificate', () => {
  it('an expired connection certificate is refused at the next frame, before any database read', async () => {
    const { loadAuthed } = await import('../../src/ee/agent/agentChannel.js');
    expect(await loadAuthed({ consumerId: 'x', fingerprint: 'f', notAfter: new Date(Date.now() - 1000) })).toBeNull();
  });
});
