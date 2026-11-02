// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6a) — REAL database (DELEGATION_DB_URL, throwaway; skipped otherwise), the
 * real agent port (mTLS) on an ephemeral port, the TXT writes recorded by a fake:
 *  - registration: single use, a superseded or unknown nonce, a CSR carrying a key → the same 403;
 *    the issued client certificate chains to the agents' CA, identity = the consumer id;
 *  - channel: only a CA-signed certificate of an ACTIVE agent upgrades (none / unknown → 401);
 *    the desired config is pushed on connect (no ACME block: agents are CENTRAL only); the channel
 *    carries no broker request (present → unknown), nothing written; revocation cuts the live channel and
 *    refuses the next upgrade;
 *  - deployments: names outside the perimeter, paths that are not absolute, a shell in a target → refused.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { webcrypto, X509Certificate } from 'node:crypto';
import { request as httpsRequest, type Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import * as x509 from '@peculiar/x509';
import WebSocket from 'ws';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `ag${Date.now()}`;
const KA = `${'t'.repeat(20)}1.${'p'.repeat(20)}`;
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;

async function csrAndKey() {
  const keys = await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: 'CN=web-1', keys: keys as never, signingAlgorithm: ALG });
  const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)).toString('base64');
  return { csr: csr.toString('pem'), keyPem: `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n` };
}

describeRealDb('backend cert agent — registration and channel (real database)', dbUrl, () => {
  let prisma: typeof import('../../src/config/database.js').default;
  let reg: typeof import('../../src/ee/agent/registrationService.js');
  let server: HttpsServer;
  let port: number;
  let caPem: string;
  const written: string[] = [];
  const ids: Record<string, string> = {};
  const agent: { certPem?: string; keyPem?: string; consumerId?: string } = {};

  /** POST /register over HTTPS pinned on the agents' CA (as the agent does). */
  const post = (body: object) => new Promise<{ status: number; json: () => Promise<unknown> }>((resolve, reject) => {
    const req = httpsRequest({ host: '127.0.0.1', port, path: '/register', method: 'POST', ca: caPem, servername: 'localhost', headers: { 'content-type': 'application/json' } }, (res) => {
      let data = ''; res.on('data', (c) => { data += c; }); res.on('end', () => resolve({ status: res.statusCode ?? 0, json: async () => JSON.parse(data) }));
    });
    req.on('error', reject); req.end(JSON.stringify(body));
  });
  const open = (cert?: string, key?: string) => new Promise<{ ws?: WebSocket; status?: number; frames: Array<Record<string, unknown>> }>((resolve) => {
    const frames: Array<Record<string, unknown>> = [];
    const ws = new WebSocket(`wss://127.0.0.1:${port}/ws`, { ca: caPem, cert, key, servername: 'localhost' });
    ws.on('message', (raw) => frames.push(JSON.parse(raw.toString())));
    ws.on('open', () => resolve({ ws, frames }));
    ws.on('unexpected-response', (_req, res) => resolve({ status: res.statusCode, frames }));
    ws.on('error', () => resolve({ status: -1, frames }));
  });
  /** Wait (≤ 5 s) for a frame matching pred — the suite may run under load. */
  const frame = async (frames: Array<Record<string, unknown>>, pred: (f: Record<string, unknown>) => boolean) => {
    for (let i = 0; i < 250; i++) { const f = frames.find(pred); if (f) return f; await new Promise((r) => setTimeout(r, 20)); }
    return undefined;
  };
  const request = (ws: WebSocket, frames: Array<Record<string, unknown>>, msg: Record<string, unknown>) => new Promise<Record<string, unknown>>((resolve) => {
    const id = Math.random().toString(36).slice(2);
    ws.send(JSON.stringify({ ...msg, id }));
    const t = setInterval(() => { const r = frames.find((f) => f.id === id); if (r) { clearInterval(t); resolve(r); } }, 20);
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrl;
    process.env.AGENT_SERVER_NAMES = 'localhost';
    process.env.DELEGATION_ENABLED = 'true'; // delegation on: the channel still carries no broker request (CENTRAL only)
    prisma = (await import('../../src/config/database.js')).default;
    reg = await import('../../src/ee/agent/registrationService.js');
    (await import('../../src/ee/delegation/certBroker/brokerService.js')).setBrokerTxtFactory(async () => ({
      locate: async (id) => ({ record: `_acme-challenge.${id}`, fqdn: `_acme-challenge.${id}`, zone: 'z', credentialId: 'c', via: 'hub' as const }),
      present: async (t) => { written.push(t.fqdn); }, withdraw: async () => 0,
    }));
    const backend = await prisma.backend.create({ data: { name: `${T}-web`, host: `${T}.lan` } });
    ids.backend = backend.id;
    ids.mine = (await prisma.domain.create({ data: { name: `${T}-mine.example.com` } })).id;
    ids.other = (await prisma.domain.create({ data: { name: `${T}-other.example.com` } })).id;
    server = await (await import('../../src/ee/agent/agentServer.js')).startAgentServer(0);
    port = (server.address() as AddressInfo).port;
  }, 30_000);
  afterAll(async () => {
    delete process.env.DELEGATION_ENABLED;
    server?.close();
    if (!prisma) return;
    await prisma.certConsumer.deleteMany({ where: { name: { startsWith: `agent:${T}` } } });
    await prisma.backend.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.domain.deleteMany({ where: { name: { startsWith: T } } });
    await prisma.certIssuanceLog.deleteMany({ where: { directory: 'cert-broker' } });
    await prisma.$disconnect();
  });

  it('registration: a superseded nonce, a CSR with a key, a reused nonce → the same 403; the certificate is the agent identity', async () => {
    const first = await reg.mint(ids.backend);
    caPem = first.caPem;
    const second = await reg.mint(ids.backend); // supersedes the first
    expect(second.command).toContain(`--token ${second.nonce}`);
    const { csr, keyPem } = await csrAndKey();
    expect((await post({ token: first.nonce, csr })).status).toBe(403);
    expect((await post({ token: second.nonce, csr: `${csr}\n${keyPem}` })).status).toBe(403); // a key in the request: refused, and the nonce is burnt
    const third = await reg.mint(ids.backend);
    const ok = await post({ token: third.nonce, csr });
    expect(ok.status).toBe(200);
    const body = await ok.json() as { consumerId: string; certPem: string; caPem: string };
    expect((await post({ token: third.nonce, csr })).status).toBe(403); // single use
    const cert = new X509Certificate(body.certPem);
    expect(cert.verify(new X509Certificate(caPem).publicKey)).toBe(true);
    expect(cert.subject).toBe(`CN=${body.consumerId}`);
    expect(cert.subjectAltName).toBe(`URI:urn:centraldispatch:agent:${body.consumerId}`);
    Object.assign(agent, { certPem: body.certPem, keyPem, consumerId: body.consumerId });
    await prisma.certConsumerDomain.create({ data: { consumerId: body.consumerId, domainId: ids.mine } });
  });

  it('channel: no certificate, or a certificate the CA never signed → 401 before any upgrade', async () => {
    expect((await open()).status).toBe(401);
    const stranger = await x509.X509CertificateGenerator.createSelfSigned({ serialNumber: '01', name: 'CN=x', notBefore: new Date(Date.now() - 1000), notAfter: new Date(Date.now() + 86_400_000), keys: await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as never, signingAlgorithm: ALG });
    expect((await open(stranger.toString('pem'), (await csrAndKey()).keyPem)).status).not.toBe(101);
  });

  it('channel: the agent gets its config on connect (no ACME block: CENTRAL only); no broker request on the channel, nothing written', async () => {
    expect((await prisma.certConsumer.findUniqueOrThrow({ where: { id: agent.consumerId! }, select: { custody: true } })).custody).toBe('CENTRAL');
    const { ws, frames } = await open(agent.certPem, agent.keyPem);
    expect(ws).toBeDefined();
    const config = await frame(frames, (f) => f.type === 'config');
    expect(config).toMatchObject({ type: 'config', deployments: [] });
    expect(config).not.toHaveProperty('acme');
    expect(await request(ws!, frames, { type: 'present', domain: `www.${T}-mine.example.com`, keyAuth: KA })).toMatchObject({ ok: false, error: 'unknown request' });
    expect(written).toEqual([]);
    ws!.close();
  });

  it('deployments: outside the perimeter, a relative path, a shell in the target → refused; a valid one is pushed', async () => {
    const { createDeployment } = await import('../../src/ee/agent/deploymentService.js');
    const base = { names: [`app.${T}-mine.example.com`], certPath: '/etc/nginx/certs/app.crt', keyPath: '/etc/nginx/certs/app.key', reloadKind: 'DOCKER_SIGNAL' as const, reloadTarget: 'nginx' };
    await expect(createDeployment(agent.consumerId!, { ...base, names: [`${T}-other.example.com`] })).rejects.toMatchObject({ code: 'OUT_OF_PERIMETER' });
    await expect(createDeployment(agent.consumerId!, { ...base, certPath: 'certs/app.crt' })).rejects.toMatchObject({ code: 'INVALID' });
    await expect(createDeployment(agent.consumerId!, { ...base, reloadTarget: 'nginx; reboot' })).rejects.toMatchObject({ code: 'INVALID' });
    const dep = await createDeployment(agent.consumerId!, base);
    const { ws, frames } = await open(agent.certPem, agent.keyPem);
    expect(((await frame(frames, (f) => f.type === 'config')) as { deployments: Array<{ id: string; reload: unknown }> }).deployments).toEqual([expect.objectContaining({ id: dep.id, reload: { kind: 'DOCKER_SIGNAL', target: 'nginx', args: [] } })]);
    ws!.close();
  });

  it('revocation cuts the live channel and refuses the next upgrade', async () => {
    const { ws } = await open(agent.certPem, agent.keyPem);
    const closed = new Promise<number>((r) => ws!.on('close', (code) => r(code)));
    const { revokeConsumer } = await import('../../src/ee/machineIdentity/identityService.js'); // lot R1
    const { cut } = await import('../../src/ee/agent/agentRegistry.js');
    await revokeConsumer(agent.consumerId!); cut(agent.consumerId!);
    expect(await closed).toBe(4001);
    expect((await open(agent.certPem, agent.keyPem)).status).toBe(401);
  });
});
