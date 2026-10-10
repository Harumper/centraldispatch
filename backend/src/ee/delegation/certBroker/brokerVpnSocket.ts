// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — the broker for REMOTE consumers, behind the VPN: like the phase-2 enrollment
 * service, it listens on a UNIX SOCKET only (shared volume with the host-network relay, which binds
 * the CD node's VPN address — ee/vpn/enrollRelay.ts, broker port). Each connection opens with a
 * PROXY v1 line carrying the requester's VPN address (authenticated by Nebula); the same broker
 * routes then apply (token + perimeter). Started only when the VPN module is on.
 */
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import brokerRoutes from './brokerRoutes.js';

const PROXY_LINE = /^PROXY TCP4 (\d{1,3}(?:\.\d{1,3}){3}) (\d{1,3}(?:\.\d{1,3}){3}) (\d{1,5}) (\d{1,5})$/;
export const parseProxySource = (line: string): string | null => PROXY_LINE.exec(line)?.[1] ?? null;

export function brokerApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use((req, _res, next) => { (req as unknown as { vpnSource?: string }).vpnSource = (req.socket as net.Socket & { vpnSource?: string }).vpnSource; next(); });
  app.use('/api/delegation/cert-broker', brokerRoutes);
  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  return app;
}

export async function startBrokerVpnSocket(socketPath: string): Promise<net.Server> {
  await fs.mkdir(path.dirname(socketPath), { recursive: true });
  await fs.rm(socketPath, { force: true });
  const httpServer = http.createServer(brokerApp());
  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 60_000;
  const server = net.createServer((sock: net.Socket & { vpnSource?: string }) => {
    sock.setTimeout(60_000, () => sock.destroy());
    let head = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf('\r\n');
      if (end < 0) { if (head.length > 108) sock.destroy(); return; } // PROXY v1 lines are ≤ 107 bytes
      sock.off('data', onData);
      const source = parseProxySource(head.subarray(0, end).toString('ascii'));
      if (!source) { sock.destroy(); return; }
      sock.vpnSource = source;
      sock.unshift(head.subarray(end + 2)); // the rest is HTTP: handed to the server as is (same as phase2Server)
      httpServer.emit('connection', sock);
    };
    sock.on('data', onData);
    sock.on('error', () => sock.destroy());
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(socketPath, () => resolve()); });
  console.log(`[CertBroker] VPN path listening on ${socketPath}`);
  return server;
}
