// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Throwaway enrollment (J1) — abuse matrix of the security core. A phase-2 request is honoured
 * once, only for the live session whose nonce it carries AND from that session's pending VPN
 * address; every refusal is the same 'forbidden' (no oracle) and consumes nothing. Pending
 * addresses are unique across parallel sessions and recycled; the machine's private key is
 * never accepted (only a PUBLIC key is signed).
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { createHash } from 'crypto';
import { createDb, type Node } from './helpers/throwawayDb.js';

const db = createDb();
const signed: Array<{ name: string; address: string; groups: string[]; duration: string }> = [];
const signedPub: Array<{ name: string; address: string; groups: string[]; duration: string; publicKeyPem: string }> = [];
let fp = 0;
jest.unstable_mockModule('../../src/config/database.js', () => ({ default: db }));
jest.unstable_mockModule('../../src/utils/encryption.js', () => ({ encrypt: (v: string) => `enc:${v}`, decrypt: (v: string) => v.replace(/^enc:/, '') }));
jest.unstable_mockModule('../../src/ee/vpn/nebulaCert.js', () => ({
  signCert: async (i: (typeof signed)[0]) => { signed.push(i); return { certPem: `CERT ${i.name} ${i.address} #${++fp}`, keyPem: `THROWAWAY-KEY #${fp}` }; },
  signPublicKey: async (i: (typeof signedPub)[0]) => { signedPub.push(i); return `REALCERT ${i.name} #${++fp}`; },
  certInfo: async (pem: string) => ({ fingerprint: `fp(${pem})`, notAfter: new Date(Date.now() + 10 * 60_000) }),
  isNebulaPublicKey: (pem: string) => !/PRIVATE/.test(pem) && /^-----BEGIN NEBULA X25519 PUBLIC KEY-----\n/.test(pem),
}));
const reload = jest.fn(async () => ({}));
jest.unstable_mockModule('../../src/ee/vpn/vpnService.js', () => ({ default: { reload } }));

const { default: throwaway, ThrowawayError } = await import('../../src/ee/vpn/throwawayService.js');
const { pendingPoolIps, parseCidr, inPendingPool } = await import('../../src/ee/vpn/cidr.js');

const PUB = '-----BEGIN NEBULA X25519 PUBLIC KEY-----\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n-----END NEBULA X25519 PUBLIC KEY-----\n';
const PRIV = '-----BEGIN NEBULA X25519 PRIVATE KEY-----\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\n-----END NEBULA X25519 PRIVATE KEY-----\n';
const forbidden = { name: 'Error', reason: 'forbidden' };

function addBackend(i: number, status: Node['status'] = 'PENDING') {
  db.st.nodes.push({ id: `n${i}`, name: `m${i}`, meshIp: `10.88.0.${10 + i}`, status, certFingerprint: null, certExpiresAt: null });
  db.st.backends.push({ id: `b${i}`, meshNodeId: `n${i}` });
}
const session = (id: string) => db.st.sessions.find((s) => s.id === id)!;

beforeEach(() => {
  db.st.nodes = []; db.st.backends = []; db.st.sessions = []; signed.length = 0; signedPub.length = 0; reload.mockClear();
  db.st.vpn = { id: 'vpn', cidr: '10.88.0.0/16', publicHost: 'vpn.example.test', caCert: 'CA', caKeyEnc: 'enc:CAKEY', nodeAddress: '10.88.0.1/16', blocklist: [] };
  addBackend(1); addBackend(2);
});

describe('mint', () => {
  it('a 10-min cert of the pending group at a pool address; only the nonce HASH is stored', async () => {
    const m = await throwaway.mint('b1');
    expect(inPendingPool(parseCidr('10.88.0.0/16')!, m.pendingIp)).toBe(true);
    expect(signed[0]).toMatchObject({ groups: ['enroll-pending'], duration: '10m', address: `${m.pendingIp}/16` });
    expect(m.nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = session(m.sessionId);
    expect(row.nonceHash).toBe(createHash('sha256').update(m.nonce).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(m.nonce);
    expect(JSON.stringify(row)).not.toContain('THROWAWAY-KEY');
    expect(m).toMatchObject({ lighthouseIp: '10.88.0.1', endpoint: 'vpn.example.test:4242', enrollPort: 4243 });
  });

  it('refuses a joined machine, an unknown backend, a CD without endpoint', async () => {
    addBackend(3, 'ACTIVE');
    await expect(throwaway.mint('b3')).rejects.toMatchObject({ code: 'NOT_PENDING' });
    await expect(throwaway.mint('nope')).rejects.toBeInstanceOf(ThrowawayError);
    db.st.vpn.publicHost = null;
    await expect(throwaway.mint('b1')).rejects.toMatchObject({ code: 'NO_ENDPOINT' });
  });

  it('parallel sessions never share a pending address (unique + retry)', async () => {
    for (let i = 3; i <= 12; i++) addBackend(i);
    const all = await Promise.all(Array.from({ length: 12 }, (_, i) => throwaway.mint(`b${i + 1}`)));
    expect(new Set(all.map((m) => m.pendingIp)).size).toBe(12);
  });

  it('a full pool is refused, and a released address is reused', async () => {
    db.st.vpn = { ...db.st.vpn, cidr: '10.88.0.0/28', nodeAddress: '10.88.0.1/28' };
    expect(pendingPoolIps(parseCidr('10.88.0.0/28')!)).toHaveLength(4);
    for (let i = 3; i <= 5; i++) addBackend(i);
    for (let i = 1; i <= 4; i++) await throwaway.mint(`b${i}`);
    addBackend(6);
    await expect(throwaway.mint('b6')).rejects.toMatchObject({ code: 'PENDING_POOL_FULL' });
    const released = db.st.sessions[0].pendingIp;
    db.st.sessions[0].expiresAt = new Date(Date.now() - 1000);
    await throwaway.sweep();
    expect((await throwaway.mint('b6')).pendingIp).toBe(released);
  });

  it('relaunch supersedes: the old throwaway is blocklisted, its nonce dead, its address released', async () => {
    const a = await throwaway.mint('b1');
    const b = await throwaway.mint('b1');
    expect(session(a.sessionId)).toMatchObject({ status: 'SUPERSEDED', pendingIp: null });
    expect(db.st.vpn.blocklist).toContain(session(a.sessionId).throwawayFingerprint);
    await expect(throwaway.phase2({ sourceIp: a.pendingIp, nonce: a.nonce, publicKeyPem: PUB })).rejects.toMatchObject(forbidden);
    await expect(throwaway.phase2({ sourceIp: b.pendingIp, nonce: b.nonce, publicKeyPem: PUB })).resolves.toMatch(/^REALCERT/);
  });
});

describe('phase 2 — abuse matrix', () => {
  it('nominal: signs the PUBLIC key as the real machine (offlan, 1 year, its mesh address), revokes the throwaway, recycles the address', async () => {
    const m = await throwaway.mint('b1');
    const cert = await throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB });
    expect(cert).toMatch(/^REALCERT m1/);
    expect(signedPub[0]).toMatchObject({ name: 'm1', address: '10.88.0.11/16', groups: ['offlan'], duration: '8760h', publicKeyPem: PUB });
    expect(session(m.sessionId)).toMatchObject({ status: 'USED', pendingIp: null });
    expect(db.st.vpn.blocklist).toContain(session(m.sessionId).throwawayFingerprint);
    expect(db.st.nodes[0].certFingerprint).toBe(`fp(${cert})`);
    expect(reload).toHaveBeenCalled();
  });

  it('replay of a used nonce → forbidden', async () => {
    const m = await throwaway.mint('b1');
    await throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB });
    await expect(throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB })).rejects.toMatchObject(forbidden);
    expect(signedPub).toHaveLength(1);
  });

  it('concurrent replay → exactly one signature', async () => {
    const m = await throwaway.mint('b1');
    const r = await Promise.allSettled([1, 2, 3].map(() => throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB })));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(signedPub).toHaveLength(1);
  });

  it("another session's nonce → forbidden, and it consumes neither session", async () => {
    const a = await throwaway.mint('b1'); const b = await throwaway.mint('b2');
    await expect(throwaway.phase2({ sourceIp: a.pendingIp, nonce: b.nonce, publicKeyPem: PUB })).rejects.toMatchObject(forbidden);
    expect([session(a.sessionId).status, session(b.sessionId).status]).toEqual(['PENDING', 'PENDING']);
  });

  it('right nonce from another VPN address (the CD node, a machine, another pending node) → forbidden, nothing consumed', async () => {
    const m = await throwaway.mint('b1'); const other = await throwaway.mint('b2');
    for (const ip of ['10.88.0.1', '10.88.0.12', other.pendingIp, '127.0.0.1']) {
      await expect(throwaway.phase2({ sourceIp: ip, nonce: m.nonce, publicKeyPem: PUB })).rejects.toMatchObject(forbidden);
    }
    expect(session(m.sessionId).status).toBe('PENDING');
  });

  it('expired session → forbidden; the sweep marks it EXPIRED and frees its address', async () => {
    const m = await throwaway.mint('b1');
    const later = new Date(m.expiresAt.getTime() + 1000);
    await expect(throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB }, later)).rejects.toMatchObject(forbidden);
    expect((await throwaway.latest('n1', later))?.status).toBe('EXPIRED');
    await throwaway.sweep(later);
    expect(session(m.sessionId)).toMatchObject({ status: 'EXPIRED', pendingIp: null });
  });

  it('a machine that joined meanwhile (or was cut) → forbidden', async () => {
    const m = await throwaway.mint('b1');
    db.st.nodes[0].status = 'REVOKED';
    await expect(throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB })).rejects.toMatchObject(forbidden);
  });

  it('a PRIVATE key (or anything but a public key) is refused before any lookup — CD never handles the real key', async () => {
    const m = await throwaway.mint('b1');
    for (const pem of [PRIV, `${PUB}${PRIV}`, 'garbage', undefined]) {
      await expect(throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: pem })).rejects.toMatchObject({ reason: 'malformed' });
    }
    for (const nonce of ['short', `${m.nonce}x`, 42, undefined]) {
      await expect(throwaway.phase2({ sourceIp: m.pendingIp, nonce, publicKeyPem: PUB })).rejects.toMatchObject({ reason: 'malformed' });
    }
    expect(signedPub).toHaveLength(0);
    expect(session(m.sessionId).status).toBe('PENDING');
  });

  it('a relaunch after an earlier enrollment revokes the previous real cert too', async () => {
    db.st.nodes[0].certFingerprint = 'fp-old-real';
    const m = await throwaway.mint('b1');
    await throwaway.phase2({ sourceIp: m.pendingIp, nonce: m.nonce, publicKeyPem: PUB });
    expect(db.st.vpn.blocklist).toEqual(expect.arrayContaining(['fp-old-real', session(m.sessionId).throwawayFingerprint]));
  });
});

describe('sweep', () => {
  it('prunes blocklist entries of throwaways expired > 1 h, keeps real revocations', async () => {
    const m = await throwaway.mint('b1');
    await throwaway.mint('b1'); // supersedes m → its fingerprint blocklisted
    db.st.vpn.blocklist = [...(db.st.vpn.blocklist as string[]), 'fp-revoked-machine'];
    const r = await throwaway.sweep(new Date(m.expiresAt.getTime() + 2 * 3600_000));
    expect(r.pruned).toBeGreaterThanOrEqual(1);
    expect(db.st.vpn.blocklist).toEqual(['fp-revoked-machine']);
  });
});
