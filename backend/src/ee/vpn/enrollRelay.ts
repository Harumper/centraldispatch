// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Phase-2 relay — a standalone process run by the `vpn-enroll` compose service (host network,
 * "vpn" profile). The API lives in a bridge network and cannot listen on the CD node's VPN
 * address; this relay does, and ONLY there (never 0.0.0.0): it binds <CD VPN address>:4243 once
 * the Nebula interface is up, accepts only clients from the pending pool, and forwards each
 * connection to the API's unix socket, prefixed with a PROXY v1 line (the client's VPN address).
 * Nebula's firewall already restricts that port to the pending group; the pool check is a second
 * lock. Config: <VPN config dir>/enroll-relay.json, written by the API; re-read every 5 s.
 */
import net from 'net';
import { readFileSync } from 'fs';
import path from 'path';

export interface RelayConfig { listenIp: string; port: number; pendingFirst: string; pendingLast: string }

const ipNum = (ip: string): number | null => {
  const p = ip.split('.').map(Number);
  return p.length === 4 && p.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ? ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3] : null;
};

/** Is this client (as the kernel reports it, possibly IPv4-mapped) inside the pending pool? */
export function fromPendingPool(remote: string | undefined, cfg: RelayConfig): boolean {
  const ip = (remote ?? '').replace(/^::ffff:/, '');
  const n = ipNum(ip); const a = ipNum(cfg.pendingFirst); const b = ipNum(cfg.pendingLast);
  return n !== null && a !== null && b !== null && n >= a && n <= b;
}

export const proxyLine = (src: string, dst: string, sport: number, dport: number) =>
  `PROXY TCP4 ${src.replace(/^::ffff:/, '')} ${dst.replace(/^::ffff:/, '')} ${sport} ${dport}\r\n`;

export function relayConnection(client: net.Socket, cfg: RelayConfig, socketPath: string): void {
  if (!fromPendingPool(client.remoteAddress, cfg)) { client.destroy(); return; }
  client.setTimeout(20_000, () => client.destroy());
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

/** Keep one listener on the configured VPN address; (re)bind when the config or the interface appears/changes. */
export function runRelay(configFile: string, socketPath: string): void {
  let server: net.Server | null = null; let bound = '';
  const tick = () => {
    const cfg = readConfig(configFile);
    const key = cfg ? `${cfg.listenIp}:${cfg.port}` : '';
    if (key === bound && server) return;
    server?.close(); server = null; bound = '';
    if (!cfg) return;
    const s = net.createServer((c) => relayConnection(c, cfg, socketPath));
    s.once('error', (e: NodeJS.ErrnoException) => { if (e.code !== 'EADDRNOTAVAIL') console.error('[VPN relay]', e.message); s.close(); });
    s.listen(cfg.port, cfg.listenIp, () => { server = s; bound = key; console.log(`[VPN relay] Listening on ${key} (pending pool ${cfg.pendingFirst}–${cfg.pendingLast}).`); });
  };
  tick();
  setInterval(tick, 5000);
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith('enrollRelay')) {
  runRelay(process.env.ENROLL_RELAY_CONFIG || '/config/enroll-relay.json', process.env.ENROLL_RELAY_SOCKET || '/sock/phase2.sock');
}
