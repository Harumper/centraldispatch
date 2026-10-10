// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Phase-2 relay — a standalone process run by the `vpn-enroll` compose service (host network,
 * "vpn" profile). The API lives in a bridge network and cannot listen on the CD node's VPN
 * address; this relay does, and ONLY there (never 0.0.0.0): it binds <CD VPN address>:4243 once
 * the Nebula interface is up, accepts only clients from the pending pool, and forwards each
 * connection to the API's unix socket, prefixed with a PROXY v1 line (the client's VPN address).
 * Nebula's firewall already restricts that port to the pending group; the pool check is a second
 * lock. Config: <VPN config dir>/enroll-relay.json, written by the API; re-read every 5 s.
 * Cert broker (lot 4): a second listener on the same address, the broker port, accepting only the
 * ENROLLED machines' addresses, forwarded to the broker's unix socket (token + perimeter behind it).
 */
import net from 'net';
import { readFileSync } from 'fs';
import path from 'path';

export interface RelayConfig { listenIp: string; port: number; pendingFirst: string; pendingLast: string; broker?: { port: number; machinesFirst: string; machinesLast: string } }

const ipNum = (ip: string): number | null => {
  const p = ip.split('.').map(Number);
  return p.length === 4 && p.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null;
};

/** Is this client (as the kernel reports it, possibly IPv4-mapped) inside [first, last]? */
export function inRange(remote: string | undefined, first: string, last: string): boolean {
  const n = ipNum((remote ?? '').replace(/^::ffff:/, '')); const a = ipNum(first); const b = ipNum(last);
  return n !== null && a !== null && b !== null && n >= a && n <= b;
}

/** Is this client inside the pending pool? */
export const fromPendingPool = (remote: string | undefined, cfg: RelayConfig): boolean => inRange(remote, cfg.pendingFirst, cfg.pendingLast);
/** Is this client an enrolled machine (cert broker listener)? */
export const fromMachines = (remote: string | undefined, cfg: RelayConfig): boolean => !!cfg.broker && inRange(remote, cfg.broker.machinesFirst, cfg.broker.machinesLast);

export const proxyLine = (src: string, dst: string, sport: number, dport: number) =>
  `PROXY TCP4 ${src.replace(/^::ffff:/, '')} ${dst.replace(/^::ffff:/, '')} ${sport} ${dport}\r\n`;

export function relayConnection(client: net.Socket, cfg: RelayConfig, socketPath: string, allowed: (remote: string | undefined, cfg: RelayConfig) => boolean = fromPendingPool, idleMs = 20_000): void {
  if (!allowed(client.remoteAddress, cfg)) { client.destroy(); return; }
  client.setTimeout(idleMs, () => client.destroy());
  const upstream = net.createConnection(socketPath, () => {
    upstream.write(proxyLine(client.remoteAddress!, client.localAddress!, client.remotePort!, client.localPort!));
    client.pipe(upstream).pipe(client);
  });
  const close = () => { client.destroy(); upstream.destroy(); };
  upstream.on('error', close); client.on('error', close); client.on('close', close); upstream.on('close', close);
}

function readConfig(file: string): RelayConfig | null {
  try {
    const c = JSON.parse(readFileSync(file, 'utf8')) as RelayConfig;
    return ipNum(c.listenIp) !== null && Number.isInteger(c.port) && ipNum(c.pendingFirst) !== null && ipNum(c.pendingLast) !== null ? c : null;
  } catch { return null; }
}

/** One listener kept on (address, port); (re)bound when its key changes or the interface appears. */
function keepListener(label: string, key: () => string, make: () => net.Server | null, listen: (s: net.Server, ready: () => void) => void): () => void {
  let server: net.Server | null = null; let bound = '';
  return () => {
    const k = key();
    if (k === bound && server) return;
    server?.close(); server = null; bound = '';
    const s = k ? make() : null;
    if (!s) return;
    s.once('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EADDRNOTAVAIL') console.error(`[VPN relay] ${label}:`, e.message); s.close(); });
    listen(s, () => { server = s; bound = k; console.log(`[VPN relay] ${label} listening on ${k}.`); });
  };
}

/** The phase-2 listener (pending pool) and, when configured, the cert broker listener (enrolled machines). */
export function runRelay(configFile: string, socketPath: string, brokerSocketPath?: string): void {
  let cfg: RelayConfig | null = null;
  const phase2 = keepListener('phase 2', () => (cfg ? `${cfg.listenIp}:${cfg.port}` : ''),
    () => net.createServer((c) => relayConnection(c, cfg!, socketPath)), (s, ready) => s.listen(cfg!.port, cfg!.listenIp, ready));
  const broker = keepListener('cert broker', () => (cfg?.broker && brokerSocketPath ? `${cfg.listenIp}:${cfg.broker.port}` : ''),
    () => net.createServer((c) => relayConnection(c, cfg!, brokerSocketPath!, fromMachines, 90_000)), (s, ready) => s.listen(cfg!.broker!.port, cfg!.listenIp, ready));
  const tick = () => { cfg = readConfig(configFile); phase2(); broker(); };
  tick();
  setInterval(tick, 5000);
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith('enrollRelay')) {
  runRelay(process.env.ENROLL_RELAY_CONFIG || '/config/enroll-relay.json', process.env.ENROLL_RELAY_SOCKET || '/sock/phase2.sock', process.env.ENROLL_RELAY_BROKER_SOCKET);
}
