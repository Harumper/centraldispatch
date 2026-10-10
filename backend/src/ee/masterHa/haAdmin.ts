// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Master HA — the edge's HAProxy runtime API over its admin socket (host-mounted, read by the
 * API): drain / ready a replica in every backend, read its state. `show stat` CSV columns used:
 * pxname, svname, scur (current sessions), status.
 */
import net from 'node:net';

export function haCommand(socketPath: string, command: string, timeoutMs = 5_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(socketPath);
    let out = '';
    const timer = setTimeout(() => { sock.destroy(); reject(new Error(`HAProxy admin socket timeout (${command})`)); }, timeoutMs);
    sock.on('connect', () => sock.write(`${command}\n`));
    sock.on('data', (d) => { out += d.toString(); });
    sock.on('end', () => { clearTimeout(timer); resolve(out); });
    sock.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

export interface ServerStat { backend: string; server: string; sessions: number; status: string }

/** Pure: the servers of the `be_*` backends from a `show stat` CSV. */
export function parseStat(csv: string): ServerStat[] {
  const lines = csv.split('\n').filter((l) => l && !l.startsWith('#'));
  const header = (csv.split('\n').find((l) => l.startsWith('# ')) ?? '').slice(2).split(',');
  const col = (name: string) => header.indexOf(name);
  return lines.map((l) => l.split(',')).filter((f) => f[0]?.startsWith('be_') && f[1] !== 'BACKEND')
    .map((f) => ({ backend: f[col('pxname')], server: f[col('svname')], sessions: Number(f[col('scur')] || 0), status: f[col('status')] }));
}

export async function serverStats(socketPath: string, server: string): Promise<ServerStat[]> {
  return parseStat(await haCommand(socketPath, 'show stat')).filter((s) => s.server === server);
}

export async function setServerState(socketPath: string, server: string, state: 'ready' | 'drain' | 'maint'): Promise<void> {
  for (const s of parseStat(await haCommand(socketPath, 'show stat')).filter((x) => x.server === server)) {
    await haCommand(socketPath, `set server ${s.backend}/${server} state ${state}`);
  }
}

/** Point a replica at its (new) address in every backend — no wait for the DNS re-resolution. */
export async function setServerAddr(socketPath: string, server: string, ip: string): Promise<void> {
  for (const s of parseStat(await haCommand(socketPath, 'show stat')).filter((x) => x.server === server)) {
    await haCommand(socketPath, `set server ${s.backend}/${server} addr ${ip}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Until `test` holds for every backend's entry of `server`, or the deadline. */
export async function waitServer(socketPath: string, server: string, test: (s: ServerStat) => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const stats = await serverStats(socketPath, server).catch(() => [] as ServerStat[]);
    if (stats.length > 0 && stats.every(test)) return true;
    if (Date.now() >= deadline) return false;
    await sleep(500);
  }
}
