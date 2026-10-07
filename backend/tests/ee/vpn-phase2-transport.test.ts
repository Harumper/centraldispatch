// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway enrollment (J1) — transport of phase 2. The service listens on a UNIX socket only
 * (no network port: unreachable off-mesh); the requester's address comes ONLY from the PROXY
 * header the relay writes (never from HTTP headers); the relay forwards only pending-pool
 * clients. signPublicKey signs a public key: no private key is ever written or produced.
 */
import { describe, it, expect, afterEach } from '@jest/globals';
import net from 'net';
import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { parseProxyLine, startPhase2Server } from '../../src/ee/vpn/phase2Server.js';
import { Phase2Refused } from '../../src/ee/vpn/throwawayService.js';
import { fromPendingPool, proxyLine, relayConnection, type RelayConfig } from '../../src/ee/vpn/enrollRelay.js';
import { signPublicKey } from '../../src/ee/vpn/nebulaCert.js';

const PUB = '-----BEGIN NEBULA X25519 PUBLIC KEY-----\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n-----END NEBULA X25519 PUBLIC KEY-----\n';
const closers: Array<() => void> = [];
afterEach(() => { closers.splice(0).forEach((c) => c()); });

async function tmpSock() { return path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'p2-')), 's.sock'); }

/** Raw exchange over the unix socket; resolves with everything the server sent before closing. */
function exchange(sock: string, payload: string): Promise<string> {
  return new Promise((resolve) => {
    const c = net.createConnection(sock, () => c.write(payload));
    let out = ''; c.on('data', (d) => { out += d; }); c.on('close', () => resolve(out)); c.on('error', () => resolve(out));
  });
}
const post = (body: string, extra = '') => `POST /phase2 HTTP/1.1\r\nHost: x\r\n${extra}Content-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;

describe('phase-2 service (unix socket + PROXY)', () => {
  it('parses only a well-formed PROXY TCP4 line', () => {
    expect(parseProxyLine('PROXY TCP4 10.88.255.200 10.88.0.1 51000 4243')).toBe('10.88.255.200');
    for (const bad of ['PROXY TCP6 ::1 ::1 1 2', 'PROXY UNKNOWN', 'GET / HTTP/1.1', 'PROXY TCP4 10.88.0.1 10.88.0.1 1 2 extra']) expect(parseProxyLine(bad)).toBeNull();
  });

  it('listens on a unix socket only, and takes the source from PROXY — not from X-Forwarded-For', async () => {
    const sock = await tmpSock(); const seen: unknown[] = [];
    const server = await startPhase2Server(sock, async (i) => { seen.push(i); return 'REALCERT\n'; });
    closers.push(() => server.close());
    expect(typeof server.address()).toBe('string');
    expect((await fs.stat(sock)).mode & 0o777).toBe(0o660);
    const res = await exchange(sock, `PROXY TCP4 10.88.255.200 10.88.0.1 5000 4243\r\n${post(`nonce123\n${PUB}`, 'X-Forwarded-For: 10.88.0.99\r\n')}`);
    expect(res).toMatch(/^HTTP\/1.1 200/);
    expect(res).toContain('REALCERT');
    expect(seen).toEqual([{ sourceIp: '10.88.255.200', nonce: 'nonce123', publicKeyPem: PUB }]);
  });

  it('drops a connection without PROXY header; refusals map to 403 / 400; wrong path 404; oversize 413', async () => {
    const sock = await tmpSock();
    const server = await startPhase2Server(sock, async ({ nonce }) => {
      if (nonce === 'bad') throw new Phase2Refused('forbidden');
      throw new Phase2Refused('malformed');
    });
    closers.push(() => server.close());
    const P = 'PROXY TCP4 10.88.255.200 10.88.0.1 5000 4243\r\n';
    expect(await exchange(sock, post(`x\n${PUB}`))).toBe('');
    expect(await exchange(sock, P + post(`bad\n${PUB}`))).toMatch(/^HTTP\/1.1 403[\s\S]*Forbidden/);
    expect(await exchange(sock, P + post('nothing'))).toMatch(/^HTTP\/1.1 400/);
    expect(await exchange(sock, `${P}GET /phase2 HTTP/1.1\r\nHost: x\r\n\r\n`)).toMatch(/^HTTP\/1.1 404/);
    expect(await exchange(sock, P + post(`x\n${'A'.repeat(5000)}`))).toMatch(/^HTTP\/1.1 413/);
  });

  it('two connections keep their own source (no cross-talk)', async () => {
    const sock = await tmpSock(); const seen: string[] = [];
    const server = await startPhase2Server(sock, async ({ sourceIp }) => { await new Promise((r) => setTimeout(r, 20)); seen.push(sourceIp); return `${sourceIp}\n`; });
    closers.push(() => server.close());
    const [a, b] = await Promise.all(['10.88.255.201', '10.88.255.202'].map((ip) => exchange(sock, `PROXY TCP4 ${ip} 10.88.0.1 5000 4243\r\n${post(`n\n${PUB}`)}`)));
    expect(a).toMatch(/10\.88\.255\.201\n$/); expect(b).toMatch(/10\.88\.255\.202\n$/);
    expect(seen.sort()).toEqual(['10.88.255.201', '10.88.255.202']);
  });
});

describe('relay (host network → unix socket)', () => {
  const cfg = (first: string, last: string): RelayConfig => ({ listenIp: '127.0.0.1', port: 0, pendingFirst: first, pendingLast: last });

  it('accepts only the pending pool (IPv4-mapped included)', () => {
    const c = cfg('10.88.255.191', '10.88.255.254');
    expect(fromPendingPool('10.88.255.200', c)).toBe(true);
    expect(fromPendingPool('::ffff:10.88.255.254', c)).toBe(true);
    for (const ip of ['10.88.0.1', '10.88.255.190', '10.88.255.255', '192.0.2.1', undefined]) expect(fromPendingPool(ip, c)).toBe(false);
    expect(proxyLine('::ffff:10.88.255.200', '10.88.0.1', 5000, 4243)).toBe('PROXY TCP4 10.88.255.200 10.88.0.1 5000 4243\r\n');
  });

  async function relayTo(c: RelayConfig) {
    const sock = await tmpSock(); const upstream: string[] = [];
    const up = net.createServer((s) => s.on('data', (d) => { upstream.push(d.toString()); s.end('OK'); }));
    await new Promise<void>((r) => up.listen(sock, r));
    const relay = net.createServer((s) => relayConnection(s, c, sock));
    await new Promise<void>((r) => relay.listen(0, '127.0.0.1', r));
    closers.push(() => { up.close(); relay.close(); });
    const port = (relay.address() as net.AddressInfo).port;
    const reply = await new Promise<string>((resolve) => {
      const s = net.createConnection(port, '127.0.0.1', () => s.write('hello')); let out = '';
      s.on('data', (d) => { out += d; }); s.on('close', () => resolve(out)); s.on('error', () => resolve(out));
    });
    return { reply, upstream };
  }

  it('forwards a pool client with a PROXY line first', async () => {
    const { reply, upstream } = await relayTo(cfg('127.0.0.1', '127.0.0.1'));
    expect(reply).toBe('OK');
    expect(upstream.join('')).toMatch(/^PROXY TCP4 127\.0\.0\.1 127\.0\.0\.1 \d+ \d+\r\nhello$/);
  });

  it('drops a client outside the pool without touching the API', async () => {
    const { reply, upstream } = await relayTo(cfg('10.88.255.191', '10.88.255.254'));
    expect(reply).toBe('');
    expect(upstream).toEqual([]);
  });
});

describe('signPublicKey (sign -in-pub)', () => {
  it('passes only the public key: no -out-key, no private key file, the cert comes back', async () => {
    let files: string[] = []; let args: string[] = [];
    const cert = await signPublicKey({ name: 'm1', address: '10.88.0.11/16', groups: ['offlan'], duration: '8760h', ca: { certPem: 'CA', keyPem: 'CAKEY' }, publicKeyPem: PUB },
      async (a, dir) => { args = a; files = await fs.readdir(dir); await fs.writeFile(path.join(dir, 'node.crt'), 'REALCERT'); return ''; });
    expect(cert).toBe('REALCERT');
    expect(args).toEqual(expect.arrayContaining(['-in-pub', 'machine.pub', '-groups', 'offlan', '-duration', '8760h', '-networks', '10.88.0.11/16']));
    expect(args).not.toContain('-out-key');
    expect(files.sort()).toEqual(['ca.crt', 'ca.key', 'machine.pub']);
    await expect(signPublicKey({ name: 'm1', address: 'x', groups: [], duration: '1h', ca: { certPem: '', keyPem: '' }, publicKeyPem: PUB.replace('PUBLIC', 'PRIVATE') }, async () => ''))
      .rejects.toThrow(/public key/);
  });
});
