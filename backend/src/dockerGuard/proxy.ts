// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard (containment lot E2) — a transparent HTTP relay between the API and the socket proxy (tecnativa): it holds
 * no socket, no capability, and sees every call. Each request is judged (policy.ts), journalled, then forwarded byte for
 * byte — streamed responses (logs follow, pull progress, wait) are piped as they come, and hijacked streams (exec start,
 * `Upgrade: tcp`) are spliced as raw TCP after the request head. Mode `audit` (default) never blocks: a request the
 * policy refuses is journalled as `would-deny` and forwarded; mode `enforce` answers it 403 instead.
 */
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { classify, INSPECTED_BODIES, type Classified } from './endpoints.js';

export type GuardMode = 'audit' | 'enforce';
export interface Verdict { reasons: string[]; summary?: string }
export type Policy = (c: Classified, body: unknown, method: string) => Promise<Verdict> | Verdict;
export interface GuardOptions { upstream: { host: string; port: number }; mode: GuardMode; policy: Policy; log?: (line: Record<string, unknown>) => void }

const MAX_BODY = 4 * 1024 * 1024; // a container / exec / network spec is a few KB
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);
const READS = new Set(['GET', 'HEAD']);
const defaultLog = (line: Record<string, unknown>) => console.log(`[DockerGuard] ${JSON.stringify(line)}`);

function strip(headers: http.IncomingHttpHeaders | http.OutgoingHttpHeaders): http.OutgoingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([k]) => !HOP.has(k.toLowerCase())));
}

async function readBody(req: http.IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw Object.assign(new Error('request body too large for the Docker guard'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

const parse = (b: Buffer | undefined): unknown => { if (!b?.length) return undefined; try { return JSON.parse(b.toString('utf8')); } catch { return undefined; } };

/** Judge + journal; true when the request must be answered 403 (enforce mode and refused). */
async function judge(o: GuardOptions, method: string, url: string, body: unknown): Promise<{ block: boolean; reasons: string[] }> {
  const c = classify(method, url);
  const v = await o.policy(c, body, method);
  const refused = v.reasons.length > 0;
  if (refused || !READS.has(method)) {
    (o.log ?? defaultLog)({
      mode: o.mode, decision: refused ? (o.mode === 'enforce' ? 'denied' : 'would-deny') : 'allow', method, path: c.path,
      endpoint: c.endpoint, ...(v.summary ? { summary: v.summary } : {}), ...(refused ? { reasons: v.reasons } : {}),
    });
  }
  return { block: refused && o.mode === 'enforce', reasons: v.reasons };
}

const refusal = (reasons: string[]) => JSON.stringify({ message: `CentralDispatch Docker guard: ${reasons.join('; ')}` });

async function handle(o: GuardOptions, agent: http.Agent, req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const method = req.method ?? 'GET'; const url = req.url ?? '/';
  const c = classify(method, url);
  const body = c.endpoint && INSPECTED_BODIES.has(c.endpoint) ? await readBody(req) : undefined;
  const { block, reasons } = await judge(o, method, url, parse(body));
  if (block) { res.writeHead(403, { 'Content-Type': 'application/json' }).end(refusal(reasons)); return; }
  const headers = strip(req.headers);
  if (body) { delete headers['content-length']; headers['content-length'] = String(body.length); }
  const up = http.request({ host: o.upstream.host, port: o.upstream.port, method, path: url, headers, agent });
  up.on('response', (ur) => { res.writeHead(ur.statusCode ?? 502, strip(ur.headers)); ur.pipe(res); });
  up.on('error', (e) => { if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: `Docker guard upstream: ${e.message}` })); else res.destroy(); });
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  if (body) up.end(body); else req.pipe(up);
}

/** Hijacked streams (exec start with `Upgrade: tcp`): judged on the request line, then spliced as raw TCP. */
async function upgrade(o: GuardOptions, req: http.IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
  socket.on('error', () => socket.destroy());
  const method = req.method ?? 'POST'; const url = req.url ?? '/';
  const { block, reasons } = await judge(o, method, url, undefined);
  if (block) { socket.end(`HTTP/1.1 403 Forbidden\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n${refusal(reasons)}`); return; }
  const up = net.connect(o.upstream.port, o.upstream.host, () => {
    const lines = [`${method} ${url} HTTP/${req.httpVersion}`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    up.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head.length) up.write(head);
    up.pipe(socket); socket.pipe(up);
  });
  up.on('error', () => socket.destroy());
  socket.on('close', () => up.destroy());
}

export function createGuard(o: GuardOptions): http.Server {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  const fail = (res: http.ServerResponse) => (e: Error & { status?: number }) => {
    if (!res.headersSent) res.writeHead(e.status ?? 500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: e.message }));
    else res.destroy();
  };
  const server = http.createServer((req, res) => { handle(o, agent, req, res).catch(fail(res)); });
  server.on('upgrade', (req, socket, head) => { upgrade(o, req, socket, head).catch(() => socket.destroy()); });
  server.requestTimeout = 0; server.timeout = 0; // logs follow / wait / events stream for as long as the caller wants
  server.headersTimeout = 60_000; server.keepAliveTimeout = 65_000;
  return server;
}
