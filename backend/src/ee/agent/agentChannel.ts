// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the protocol on an agent's channel (JSON text frames, ≤ 64 KiB).
 *  agent → CD: hello {version, host, platform} · ping · requests with an `id`: present / cleanup
 *              {domain, keyAuth} (the lot 4 broker, scoped to the agent's perimeter), report {certPem}
 *              (its PUBLIC chain), status {deploymentId, ok, error?, fingerprint?, notAfter?},
 *              rotate {csr} (6b: a new client certificate; the one of THIS connection stays valid
 *              until the new one is used), update-status {ok, version?, error?} (6b),
 *              mirror-fetch {root, paths} / mirror-status {digest, ok} (étape 5, standby hosts only)
 *  CD → agent: config {acme, deployments} on connect and on every change · certificate {deploymentId,
 *              certPem, keyPem} (6b, CENTRAL only) · update {version} (6b) · mirror {root, digest, files}
 *              (étape 5) · pong · result {id, ok, error?, …}
 * Every request re-reads the consumer: a revoked agent is cut, a narrowed perimeter applies at once.
 * Lot C3: EVERY frame (ping and hello included) re-checks the connection's certificate — still this
 * agent's current one (or the previous one during a rotation overlap), not expired — else the channel is
 * cut: a stolen old certificate or a re-registered agent's former one cannot act. A rotation is accepted
 * from the CURRENT certificate only. The broker requests (present / cleanup) need DELEGATION_ENABLED:
 * turning agents on never opens the broker.
 */
import type { WebSocket, RawData } from 'ws';
import prisma from '../../config/database.js';
import { present, cleanup, reportCertificate, OutOfPerimeterError, MalformedError } from '../delegation/certBroker/brokerService.js';
import type { AuthedConsumer } from '../delegation/certBroker/consumerService.js';
import { recordStatus, DeploymentError } from './deploymentService.js';
import { syncAgentTransportSoon } from './agentTransport.js';
import { attach, pushConfig } from './agentRegistry.js';
import { pushCertificates, notePushResult } from './centralService.js';
import { signAgentCsr } from './agentPki.js';
import { mirrorFetch, mirrorStatus, StandbyError } from '../masterHa/standby/standbyService.js';
import { isDelegationEnabled } from '../../utils/features.js';

type Msg = { id?: unknown; type?: unknown; [k: string]: unknown };

/** What a connection authenticated with (lot C3: re-checked at every frame). */
export interface ChannelAuth { consumerId: string; fingerprint: string; notAfter: Date }

/** The agent behind this connection NOW, or null (revoked, re-registered, rotated away, certificate expired). */
export async function loadAuthed(conn: ChannelAuth, now: Date = new Date()): Promise<(AuthedConsumer & { current: boolean }) | null> {
  if (conn.notAfter.getTime() <= now.getTime()) return null;
  const row = await prisma.certConsumer.findUnique({ where: { id: conn.consumerId }, select: { id: true, name: true, custody: true, revokedAt: true, backendId: true, agentFingerprint: true, agentPrevFingerprint: true, standbyHost: { select: { id: true } }, domains: { select: { domain: { select: { name: true } } } } } });
  if (!row || row.revokedAt || (!row.backendId && !row.standbyHost)) return null;
  const current = row.agentFingerprint === conn.fingerprint;
  if (!current && row.agentPrevFingerprint !== conn.fingerprint) return null;
  return { id: row.id, name: row.name, custody: row.custody, domains: row.domains.map((d) => d.domain.name.toLowerCase()), current };
}

function errorText(e: unknown): string {
  if (e instanceof OutOfPerimeterError) return `out of perimeter: ${e.message}`;
  if (e instanceof MalformedError || e instanceof DeploymentError || e instanceof StandbyError) return e.message;
  if ((e as Error).name === 'RateLimitedError') return `rate limited: ${(e as Error).message}`;
  console.error('[Agent] request failed:', (e as Error).message);
  return 'internal error';
}

/** Rotation: sign the new CSR; the certificate of the requesting connection becomes the overlap one. Lot C3: from the CURRENT certificate only. */
async function rotate(consumerId: string, connectionFingerprint: string, csr: unknown, current: boolean): Promise<Record<string, unknown>> {
  if (!current) throw new MalformedError('a rotation is accepted from the current client certificate only');
  if (typeof csr !== 'string' || csr.length > 8192) throw new MalformedError('a CSR is expected');
  let signed: Awaited<ReturnType<typeof signAgentCsr>>;
  try { signed = await signAgentCsr(csr, consumerId); } catch (e) { throw new MalformedError((e as Error).message); }
  await prisma.certConsumer.update({ where: { id: consumerId }, data: { agentFingerprint: signed.fingerprint, agentPrevFingerprint: connectionFingerprint, agentCertExpiresAt: signed.notAfter } });
  console.log(`[Agent] consumer ${consumerId}: client certificate rotated (until ${signed.notAfter.toISOString()})`);
  return { certPem: signed.certPem };
}

async function updateStatus(consumerId: string, msg: Msg): Promise<void> {
  const error = msg.ok === true ? null : (typeof msg.error === 'string' ? msg.error.slice(0, 500) : 'update failed');
  // the order is over either way: no longer « pending » in the UI; a refusal or a rollback stays visible as the error
  await prisma.certConsumer.update({ where: { id: consumerId }, data: { agentUpdateError: error, agentTargetVersion: null, agentTargetAt: null } });
}

const brokerGate = () => { if (!isDelegationEnabled()) throw new MalformedError('the cert broker is not enabled on this CentralDispatch (DELEGATION_ENABLED)'); };

async function handleRequest(consumer: AuthedConsumer & { current: boolean }, msg: Msg, connectionFingerprint: string): Promise<Record<string, unknown> | void> {
  switch (msg.type) {
    case 'rotate': return rotate(consumer.id, connectionFingerprint, msg.csr, consumer.current);
    case 'mirror-fetch': return mirrorFetch(consumer.id, msg.paths); // étape 5: standby hosts only
    case 'mirror-status': await mirrorStatus(consumer.id, { digest: msg.digest, ok: msg.ok, error: msg.error }); return;
    case 'update-status': await updateStatus(consumer.id, msg); return;
    case 'present': brokerGate(); await present(consumer, { domain: msg.domain, keyAuth: msg.keyAuth }); return;
    case 'cleanup': brokerGate(); await cleanup(consumer, { domain: msg.domain, keyAuth: msg.keyAuth }); return;
    case 'report': await reportCertificate(consumer, msg.certPem); return;
    case 'status':
      await recordStatus(consumer.id, { deploymentId: msg.deploymentId, ok: msg.ok, error: msg.error, fingerprint: msg.fingerprint, notAfter: msg.notAfter });
      if (msg.ok === true) syncAgentTransportSoon(); // brique 3 Part B: an installed certificate can drive its service's transport
      if (typeof msg.deploymentId === 'string') notePushResult(msg.deploymentId, msg.ok === true, msg.fingerprint); // lot C3: CD backs off a failed push
      return;
    default: throw new MalformedError('unknown request');
  }
}

async function onMessage(ws: WebSocket, conn: ChannelAuth, raw: RawData): Promise<void> {
  let msg: Msg;
  try { msg = JSON.parse(raw.toString()) as Msg; } catch { ws.close(4002, 'malformed frame'); return; }
  const consumer = await loadAuthed(conn); // lot C3: every frame
  if (!consumer) { ws.close(4001, 'certificate no longer valid for this agent'); return; }
  if (msg.type === 'ping') { ws.send(JSON.stringify({ type: 'pong' })); await touch(conn.consumerId); return; }
  if (msg.type === 'hello') { await touch(conn.consumerId, msg); return; }
  const id = typeof msg.id === 'string' ? msg.id.slice(0, 64) : null;
  try {
    const data = await handleRequest(consumer, msg, conn.fingerprint);
    if (id) ws.send(JSON.stringify({ ...(data ?? {}), type: 'result', id, ok: true }));
  } catch (e) {
    if (id) ws.send(JSON.stringify({ type: 'result', id, ok: false, error: errorText(e) }));
  }
}

async function touch(consumerId: string, hello?: Msg): Promise<void> {
  const data: Record<string, unknown> = { lastUsedAt: new Date() };
  if (hello) {
    if (typeof hello.version === 'string') data.agentVersion = hello.version.slice(0, 40);
    if (typeof hello.host === 'string') data.agentHost = hello.host.slice(0, 253);
    if (typeof hello.platform === 'string' && /^[a-z0-9]+-[a-z0-9]+$/.test(hello.platform)) data.agentPlatform = hello.platform;
  }
  await prisma.certConsumer.update({ where: { id: consumerId }, data }).catch(() => {});
}

/** A freshly authenticated channel (its certificate matched an active agent). */
export function serveChannel(ws: WebSocket, consumerId: string, fingerprint: string, notAfter: Date): void {
  attach(consumerId, ws);
  const conn: ChannelAuth = { consumerId, fingerprint, notAfter };
  ws.on('message', (raw) => { onMessage(ws, conn, raw).catch((e) => console.error('[Agent] frame failed:', (e as Error).message)); });
  pushConfig(consumerId)
    .then(() => pushCertificates(consumerId)) // CENTRAL: whatever it does not hold yet
    .catch((e) => console.error('[Agent] initial config not sent:', (e as Error).message));
  console.log(`[Agent] channel up for consumer ${consumerId}`);
}
