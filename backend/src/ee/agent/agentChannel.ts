// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the protocol on an agent's channel (JSON text frames, ≤ 64 KiB).
 *  agent → CD: hello {version, host} · ping · requests with an `id`: present / cleanup {domain, keyAuth}
 *              (the lot 4 broker, scoped to the agent's perimeter), report {certPem} (its PUBLIC chain),
 *              status {deploymentId, ok, error?, fingerprint?, notAfter?}
 *  CD → agent: config {acme, deployments} on connect and on every change · pong · result {id, ok, error?}
 * Every request re-reads the consumer: a revoked agent is cut, a narrowed perimeter applies at once.
 */
import type { WebSocket, RawData } from 'ws';
import prisma from '../../config/database.js';
import { present, cleanup, reportCertificate, OutOfPerimeterError, MalformedError } from '../delegation/certBroker/brokerService.js';
import type { AuthedConsumer } from '../delegation/certBroker/consumerService.js';
import { recordStatus, DeploymentError } from './deploymentService.js';
import { attach, cut, pushConfig } from './agentRegistry.js';

type Msg = { id?: unknown; type?: unknown; [k: string]: unknown };

async function loadAuthed(consumerId: string): Promise<AuthedConsumer | null> {
  const row = await prisma.certConsumer.findUnique({ where: { id: consumerId }, select: { id: true, name: true, custody: true, revokedAt: true, backendId: true, domains: { select: { domain: { select: { name: true } } } } } });
  if (!row || row.revokedAt || !row.backendId) return null;
  return { id: row.id, name: row.name, custody: row.custody, domains: row.domains.map((d) => d.domain.name.toLowerCase()) };
}

function errorText(e: unknown): string {
  if (e instanceof OutOfPerimeterError) return `out of perimeter: ${e.message}`;
  if (e instanceof MalformedError || e instanceof DeploymentError) return e.message;
  if ((e as Error).name === 'RateLimitedError') return `rate limited: ${(e as Error).message}`;
  console.error('[Agent] request failed:', (e as Error).message);
  return 'internal error';
}

async function handleRequest(consumer: AuthedConsumer, msg: Msg): Promise<void> {
  switch (msg.type) {
    case 'present': await present(consumer, { domain: msg.domain, keyAuth: msg.keyAuth }); return;
    case 'cleanup': await cleanup(consumer, { domain: msg.domain, keyAuth: msg.keyAuth }); return;
    case 'report': await reportCertificate(consumer, msg.certPem); return;
    case 'status': await recordStatus(consumer.id, { deploymentId: msg.deploymentId, ok: msg.ok, error: msg.error, fingerprint: msg.fingerprint, notAfter: msg.notAfter }); return;
    default: throw new MalformedError('unknown request');
  }
}

async function onMessage(ws: WebSocket, consumerId: string, raw: RawData): Promise<void> {
  let msg: Msg;
  try { msg = JSON.parse(raw.toString()) as Msg; } catch { ws.close(4002, 'malformed frame'); return; }
  if (msg.type === 'ping') { ws.send(JSON.stringify({ type: 'pong' })); await touch(consumerId); return; }
  if (msg.type === 'hello') { await touch(consumerId, msg); return; }
  const consumer = await loadAuthed(consumerId);
  if (!consumer) { cut(consumerId); return; }
  const id = typeof msg.id === 'string' ? msg.id.slice(0, 64) : null;
  try {
    await handleRequest(consumer, msg);
    if (id) ws.send(JSON.stringify({ type: 'result', id, ok: true }));
  } catch (e) {
    if (id) ws.send(JSON.stringify({ type: 'result', id, ok: false, error: errorText(e) }));
  }
}

async function touch(consumerId: string, hello?: Msg): Promise<void> {
  const data: Record<string, unknown> = { lastUsedAt: new Date() };
  if (hello) {
    if (typeof hello.version === 'string') data.agentVersion = hello.version.slice(0, 40);
    if (typeof hello.host === 'string') data.agentHost = hello.host.slice(0, 253);
  }
  await prisma.certConsumer.update({ where: { id: consumerId }, data }).catch(() => {});
}

/** A freshly authenticated channel (its certificate matched an active agent). */
export function serveChannel(ws: WebSocket, consumerId: string): void {
  attach(consumerId, ws);
  ws.on('message', (raw) => { onMessage(ws, consumerId, raw).catch((e) => console.error('[Agent] frame failed:', (e as Error).message)); });
  pushConfig(consumerId).catch((e) => console.error('[Agent] initial config not sent:', (e as Error).message));
  console.log(`[Agent] channel up for consumer ${consumerId}`);
}
