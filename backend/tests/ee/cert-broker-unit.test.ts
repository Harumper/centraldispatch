// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Cert broker (lot 4) — pure parts: Basic credentials, constant-time secret check, the perimeter
 * (a domain or its subdomains; a wildcard counts as its base; never a lookalike suffix), the TXT value
 * computed from lego's RAW key authorization, and the VPN relay's source filter (enrolled machines
 * on the broker port, the pending pool on phase 2 — never the other way round), plus a real relayed
 * connection carrying the requester's address in a PROXY v1 line.
 */
import { describe, it, expect } from '@jest/globals';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
const { parseBasic, secretMatches } = await import('../../src/ee/delegation/certBroker/consumerToken.js');
const { hashSecret, newSecret } = await import('../../src/ee/machineIdentity/identityToken.js'); // lot R1
const { inPerimeter } = await import('../../src/ee/machineIdentity/identityService.js');
const { txtValueOf, reportCertificate, MalformedError } = await import('../../src/ee/delegation/certBroker/brokerService.js');
const { selfSignedLeaf } = await import('../helpers/testChain.js');
const { parseProxySource } = await import('../../src/ee/delegation/certBroker/brokerVpnSocket.js');
const { fromMachines, fromPendingPool, relayConnection } = await import('../../src/ee/vpn/enrollRelay.js');

describe('credentials', () => {
  it('Basic auth parsed; the secret matches its hash only (constant-time compare)', () => {
    const secret = newSecret();
    expect(parseBasic(`Basic ${Buffer.from(`id-1:${secret}`).toString('base64')}`)).toEqual({ user: 'id-1', pass: secret });
    for (const bad of [undefined, 'Bearer x', 'Basic !!', `Basic ${Buffer.from('nocolon').toString('base64')}`]) expect(parseBasic(bad)).toBeNull();
    expect([secretMatches(secret, hashSecret(secret)), secretMatches(`${secret}x`, hashSecret(secret)), secretMatches(secret, 'zz')]).toEqual([true, false, false]);
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 random bytes
  });
});

describe('perimeter', () => {
  const domains = ['shop.example.com', 'b.org'];
  it('a perimeter domain, its subdomains, a wildcard of them — nothing else (no lookalike suffix)', () => {
    expect(['shop.example.com', 'api.shop.example.com', '*.shop.example.com', 'B.ORG.', 'x.y.b.org'].every((n) => inPerimeter(n, domains))).toBe(true);
    expect(['example.com', 'evilshop.example.com', 'shop.example.com.evil.net', 'notb.org', '*.example.com'].some((n) => inPerimeter(n, domains))).toBe(false);
  });
  it('lot C2: a sub-domain that is ANOTHER CD domain is not in the perimeter (most specific domain); nor a wildcard covering it', () => {
    const all = ['shop.example.com', 'api.shop.example.com', 'b.org'];
    expect(['api.shop.example.com', 'x.api.shop.example.com', '*.shop.example.com'].some((n) => inPerimeter(n, domains, all))).toBe(false);
    expect(['www.shop.example.com', '*.b.org', 'shop.example.com'].every((n) => inPerimeter(n, domains, all))).toBe(true);
  });
});

describe('lot C2 — reported certificate', () => {
  it('a self-signed certificate is refused before anything is stored', async () => {
    const pem = await selfSignedLeaf(['shop.example.com']);
    await expect(reportCertificate({ id: 'c', name: 'c', custody: 'ISOLATED', domains: ['shop.example.com'] }, pem)).rejects.toThrow(MalformedError);
    await expect(reportCertificate({ id: 'c', name: 'c', custody: 'ISOLATED', domains: ['shop.example.com'] }, pem)).rejects.toThrow(/self-signed/);
  });
});

describe('TXT value', () => {
  it('base64url(SHA-256(keyAuth)) — what lego writes in its own mode (RFC 8555 §8.4)', () => {
    const ka = 'tokentokentokentoken.thumbprintthumbprint';
    expect(txtValueOf(ka)).toBe(createHash('sha256').update(ka).digest('base64url'));
  });
});

describe('VPN relay', () => {
  const cfg = { listenIp: '10.88.0.1', port: 4243, pendingFirst: '10.88.255.190', pendingLast: '10.88.255.254', broker: { port: 4244, machinesFirst: '10.88.0.2', machinesLast: '10.88.255.189' } };
  it('broker port: enrolled machines only — not the pending pool, not the CD node, not outside the mesh', () => {
    expect([fromMachines('10.88.0.2', cfg), fromMachines('::ffff:10.88.10.7', cfg)]).toEqual([true, true]);
    expect([fromMachines('10.88.255.200', cfg), fromMachines('10.88.0.1', cfg), fromMachines('192.168.1.5', cfg), fromMachines('10.88.0.2', { ...cfg, broker: undefined })]).toEqual([false, false, false, false]);
    expect([fromPendingPool('10.88.255.200', cfg), fromPendingPool('10.88.0.2', cfg)]).toEqual([true, false]);
  });
  it('a relayed connection reaches the broker socket prefixed by a PROXY v1 line with the requester\'s address; an outsider is dropped', async () => {
    const sock = path.join(os.tmpdir(), `broker-${process.pid}.sock`);
    const received: string[] = [];
    const upstream = net.createServer((s) => s.on('data', (d) => { received.push(d.toString()); s.end(); }));
    await new Promise<void>((r) => upstream.listen(sock, r));
    const local = { ...cfg, broker: { port: 0, machinesFirst: '127.0.0.2', machinesLast: '127.0.0.9' } };
    const relay = net.createServer((c) => relayConnection(c, local, sock, fromMachines));
    await new Promise<void>((r) => relay.listen(0, '127.0.0.1', r));
    const port = (relay.address() as net.AddressInfo).port;
    const send = (localAddress: string) => new Promise<void>((resolve) => {
      const c = net.createConnection({ port, host: '127.0.0.1', localAddress }, () => c.write('GET / HTTP/1.1\r\n\r\n'));
      c.on('close', () => resolve()); c.on('error', () => resolve());
    });
    await send('127.0.0.2'); // an enrolled machine
    await send('127.0.0.1'); // outside the machines range: dropped
    relay.close(); upstream.close();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatch(/^PROXY TCP4 127\.0\.0\.2 127\.0\.0\.1 \d+ \d+\r\nGET \/ HTTP\/1\.1/);
    expect(parseProxySource(received[0].split('\r\n')[0])).toBe('127.0.0.2');
  });
});
