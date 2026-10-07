// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Phase-2 enrollment service. It listens on a UNIX SOCKET only (shared volume with the
 * host-network relay, enrollRelay.ts) — never on a network port, so nothing outside the mesh can
 * reach it. The relay accepts TCP on the CD node's VPN address and prefixes each connection with a
 * PROXY v1 line carrying the requester's VPN address; that address is trustworthy because the
 * Nebula handshake authenticated it and TCP needs the return path through the tunnel.
 *
 *   POST /phase2   text/plain   line 1: the single-use nonce, then the machine's PUBLIC key (PEM)
 *   → 200 text/plain: the real cert (PEM)  |  403 "Forbidden" for any refusal  |  400 malformed
 */
import net from 'net';
import http from 'http';
import { promises as fs } from 'fs';
import path from 'path';
import throwaway, { Phase2Refused } from './throwawayService.js';
import { VPN_ENROLL_SOCKET } from './vpnConstants.js';

const MAX_BODY = 4096;
const PROXY_LINE = /^PROXY TCP4 (\d{1,3}(?:\.\d{1,3}){3}) (\d{1,3}(?:\.\d{1,3}){3}) (\d{1,5}) (\d{1,5})$/;

/** The PROXY v1 header → the requester's address, or null when absent/malformed (connection dropped). */
export function parseProxyLine(line: string): string | null {
  const m = PROXY_LINE.exec(line);
  return m ? m[1] : null;
}

type Phase2 = (input: { sourceIp: string; nonce: unknown; publicKeyPem: unknown }) => Promise<string>;
/** The connection's VPN source address, set from its PROXY header (per socket — never shared between connections). */
type ProxiedSocket = net.Socket & { vpnSource?: string };

function reply(res: http.ServerResponse, status: number, body: string) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', Connection: 'close' });
  res.end(body);
}

/** The HTTP handler (exported for tests): the source address comes from the PROXY header, never from the request. */
export function createPhase2Handler(phase2: Phase2 = (i) => throwaway.phase2(i)) {
  return (req: http.IncomingMessage, res: http.ServerResponse) => {
    const sourceIp = (req.socket as ProxiedSocket).vpnSource;
    if (req.method !== 'POST' || req.url !== '/phase2' || !sourceIp) return reply(res, 404, 'Not found\n');
    let size = 0; const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => { size += c.length; if (size > MAX_BODY) { reply(res, 413, 'Too large\n'); req.destroy(); } else chunks.push(c); });
    req.on('end', async () => {
      if (res.headersSent) return;
      const body = Buffer.concat(chunks).toString('utf8'); // never logged: it is public, but keep logs clean
      const nl = body.indexOf('\n');
      try {
        const cert = await phase2({ sourceIp, nonce: nl > 0 ? body.slice(0, nl).trim() : undefined, publicKeyPem: nl > 0 ? body.slice(nl + 1) : undefined });
        reply(res, 200, cert);
      } catch (e) {
        if (e instanceof Phase2Refused) return reply(res, e.reason === 'malformed' ? 400 : 403, e.reason === 'malformed' ? 'Malformed request\n' : 'Forbidden\n');
        console.error('[VPN] Phase-2 enrollment failed:', (e as Error).message);
        reply(res, 500, 'Enrollment failed: relaunch it in CentralDispatch\n');
      }
    });
  };
}

/** Start the service on the unix socket; each connection must open with a PROXY v1 line. */
export async function startPhase2Server(socketPath = VPN_ENROLL_SOCKET, phase2?: Phase2): Promise<net.Server> {
  await fs.mkdir(path.dirname(socketPath), { recursive: true });
  await fs.rm(socketPath, { force: true });
  const httpServer = http.createServer(createPhase2Handler(phase2));
  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 15_000;
  const server = net.createServer((sock: ProxiedSocket) => {
    sock.setTimeout(15_000, () => sock.destroy());
    let head = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n');
      if (end < 0) { if (head.length > 108) sock.destroy(); return; } // PROXY v1 lines are ≤ 107 bytes
      sock.off('data', onData);
      const sourceIp = parseProxyLine(head.subarray(0, end).toString('ascii'));
      if (!sourceIp) { sock.destroy(); return; }
      sock.vpnSource = sourceIp;
      sock.unshift(head.subarray(end + 2));
      httpServer.emit('connection', sock);
    };
    sock.on('data', onData);
    sock.on('error', () => sock.destroy());
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(socketPath, () => resolve()); });
  await fs.chmod(socketPath, 0o660);
  console.log(`[VPN] Phase-2 enrollment service on ${socketPath} (reached through the VPN relay only).`);
  return server;
}
