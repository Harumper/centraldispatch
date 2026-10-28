// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the agent port (AGENT_PORT, 4245): HTTPS with the agents' private CA,
 * client certificates requested but optional at the TLS layer:
 *  - POST /register {token, csr} — no client certificate yet; the one-time nonce authenticates;
 *  - GET  /ws (WebSocket upgrade) — ONLY with a client certificate signed by the CA whose SHA-256
 *    matches an active (not revoked) agent; anything else is refused before the upgrade.
 * Outbound from the backend, independent from the VPN and from the UI's nginx.
 */
import https from 'node:https';
import type { TLSSocket } from 'node:tls';
import express from 'express';
import { WebSocketServer } from 'ws';
import prisma from '../../config/database.js';
import { ensureAgentPki, normalizeFingerprint, onEndpointReissued, type AgentTls } from './agentPki.js';
import { register, RegistrationRefused } from './registrationService.js';
import { serveChannel } from './agentChannel.js';
import { agentPort } from './agentConstants.js';
import { releaseFilePath } from './releases.js';

const attempts = new Map<string, { n: number; since: number }>();
const WINDOW_MS = 600_000;
/** Lot C3: the windows that ended are dropped (the map grew forever). */
export function purgeAttempts(now: number = Date.now()): number {
  let n = 0;
  for (const [ip, a] of attempts) if (now - a.since > WINDOW_MS) { attempts.delete(ip); n++; }
  return n;
}
setInterval(() => purgeAttempts(), WINDOW_MS).unref();
/**
 * 10 registration attempts per SOURCE ADDRESS per 10 minutes. Behind a NAT every backend shares one
 * address — the limit is then per site, not per agent (a mass registration from one site is paced).
 */
function throttled(ip: string): boolean {
  const now = Date.now(); const a = attempts.get(ip);
  if (!a || now - a.since > 600_000) { attempts.set(ip, { n: 1, since: now }); return false; }
  a.n += 1; return a.n > 10;
}

export function agentApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.post('/register', express.json({ limit: '16kb' }), async (req, res) => {
    if (throttled(req.socket.remoteAddress ?? '?')) return res.status(429).json({ error: 'too many attempts' });
    try { res.set('Cache-Control', 'no-store').json(await register(req.body ?? {})); } catch (e) {
      if (!(e instanceof RegistrationRefused)) console.error('[Agent] registration failed:', (e as Error).message);
      res.status(403).json({ error: 'registration refused' });
    }
  });
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  // lot 6b: signed releases, for authenticated agents only (the agent verifies them before any swap)
  app.get('/releases/:version/:platform/:file', async (req, res) => {
    const who = await identify(req.socket as TLSSocket).catch(() => null);
    if (!who) return res.status(401).end();
    const file = await releaseFilePath(req.params.version, req.params.platform, req.params.file);
    return file ? res.sendFile(file) : res.status(404).json({ error: 'no such signed release' });
  });
  return app;
}

/**
 * The agent behind an authenticated client certificate, or null. Rotation overlap (lot 6b): the
 * previous certificate still opens the channel until the new one is used once — then it is dropped.
 */
export async function identify(socket: TLSSocket): Promise<{ consumerId: string; fingerprint: string; notAfter: Date; certDer: Buffer } | null> {
  if (!socket.authorized) return null;
  const peer = socket.getPeerCertificate();
  const raw = peer?.fingerprint256;
  if (!raw) return null;
  const notAfter = new Date(peer.valid_to); // lot C3: the channel lives no longer than its certificate
  const fingerprint = normalizeFingerprint(raw);
  const row = await prisma.certConsumer.findFirst({ where: { OR: [{ agentFingerprint: fingerprint }, { agentPrevFingerprint: fingerprint }] }, select: { id: true, revokedAt: true, backendId: true, agentFingerprint: true, agentPrevFingerprint: true, standbyHost: { select: { id: true } } } });
  if (!row || row.revokedAt || (!row.backendId && !row.standbyHost)) return null; // a backend's agent, or a Master standby host's (étape 5)
  if (row.agentFingerprint === fingerprint && row.agentPrevFingerprint) {
    await prisma.certConsumer.update({ where: { id: row.id }, data: { agentPrevFingerprint: null } });
    console.log(`[Agent] consumer ${row.id}: rotated certificate in use, the previous one is retired`);
  }
  return { consumerId: row.id, fingerprint, notAfter, certDer: peer.raw }; // lot E1: its key seals the CENTRAL push
}

/** The TLS material of the agent port (server certificate + the CA its clients are checked against). */
const contextOf = (tls: AgentTls) => ({ key: tls.serverKey, cert: tls.serverCert, ca: [tls.caCert], minVersion: 'TLSv1.3' as const });
/** How often the live port re-checks its certificate (expiry < 30 days → re-issued) when no registration does. */
export const ENDPOINT_CHECK_MS = 6 * 3_600_000;

/**
 * Lot agent-4 — the endpoint certificate is re-issued by ensureAgentPki (expiring, AGENT_SERVER_NAMES changed): at a
 * registration, at this periodic check, or by another API process sharing the database. The LIVE server takes it
 * (setSecureContext): new handshakes present it, established channels are untouched — no API restart.
 */
function keepEndpointFresh(server: https.Server, first: AgentTls): void {
  let current = first.serverCert;
  const refresh = async () => {
    const tls = await ensureAgentPki();
    if (tls.serverCert === current) return;
    server.setSecureContext(contextOf(tls));
    current = tls.serverCert;
    console.log('[Agent] agent port now presents the re-issued endpoint certificate');
  };
  const run = () => { refresh().catch((e) => console.error('[Agent] endpoint certificate not reloaded:', (e as Error).message)); };
  const unsubscribe = onEndpointReissued(run);
  const timer = setInterval(run, ENDPOINT_CHECK_MS);
  timer.unref();
  server.on('close', () => { clearInterval(timer); unsubscribe(); });
}

export async function startAgentServer(port: number = agentPort()): Promise<https.Server> {
  const tls = await ensureAgentPki();
  const server = https.createServer({ ...contextOf(tls), requestCert: true, rejectUnauthorized: false }, agentApp());
  keepEndpointFresh(server, tls);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    const deny = () => { socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); };
    if (new URL(req.url ?? '/', 'https://agent').pathname !== '/ws') return deny();
    identify(socket as TLSSocket).then((who) => {
      if (!who) return deny();
      wss.handleUpgrade(req, socket, head, (ws) => serveChannel(ws, who.consumerId, who.fingerprint, who.notAfter, who.certDer));
    }).catch(() => deny());
  });
  await new Promise<void>((resolve) => server.listen(port, '0.0.0.0', resolve));
  console.log(`[Agent] agent port listening on ${port} (mTLS)`);
  return server;
}
