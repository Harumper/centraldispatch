// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot agent-4 — the agent port's certificate is reloaded LIVE. REAL database (DELEGATION_DB_URL, throwaway; skipped
 * otherwise), the real port on an ephemeral port: the endpoint certificate re-issued while the server runs (here by a
 * changed AGENT_SERVER_NAMES, as a registration's ensureAgentPki would) is presented by the NEXT handshake — no restart —
 * while a connection established before keeps its socket; the re-issued certificate chains to the same agents' CA.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { connect, type TLSSocket, type PeerCertificate } from 'node:tls';
import type { Server as HttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { X509Certificate } from 'node:crypto';
import { describeRealDb } from '../helpers/realDb.js';

const dbUrl = process.env.DELEGATION_DB_URL;
const T = `agr${Date.now()}`;

describeRealDb('agent port — endpoint certificate reloaded live (real database)', dbUrl, () => {
  let pki: typeof import('../../src/ee/agent/agentPki.js');
  let server: HttpsServer; let port: number;
  const before = process.env.AGENT_SERVER_NAMES;
  const open = (): Promise<{ socket: TLSSocket; cert: PeerCertificate }> => new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port, rejectUnauthorized: false, servername: 'localhost' }, () => resolve({ socket, cert: socket.getPeerCertificate() }));
    socket.once('error', reject);
  });
  const presented = async () => { const { socket, cert } = await open(); socket.destroy(); return cert; };

  beforeAll(async () => {
    pki = await import('../../src/ee/agent/agentPki.js');
    server = await (await import('../../src/ee/agent/agentServer.js')).startAgentServer(0);
    port = (server.address() as AddressInfo).port;
  }, 30_000);
  afterAll(async () => {
    if (before === undefined) delete process.env.AGENT_SERVER_NAMES; else process.env.AGENT_SERVER_NAMES = before;
    if (pki) await pki.ensureAgentPki(); // the shared row back to the default names
    server?.close();
    await (await import('../../src/config/database.js')).default.$disconnect();
  });

  it('a re-issue while the server runs: the next handshake gets the new certificate, the open connection is kept', async () => {
    const held = await open();
    try {
      const old = held.cert.fingerprint256;
      process.env.AGENT_SERVER_NAMES = `${T}.agents.test`;
      const reissued = await pki.ensureAgentPki(); // what a registration does
      let now = await presented();
      for (let i = 0; i < 50 && now.fingerprint256 === old; i++) { await new Promise((r) => setTimeout(r, 20)); now = await presented(); }
      expect(now.fingerprint256).not.toBe(old);
      expect(now.fingerprint256).toBe(new X509Certificate(reissued.serverCert).fingerprint256);
      expect(now.subjectaltname).toContain(`${T}.agents.test`);
      expect(new X509Certificate(reissued.serverCert).verify(new X509Certificate(reissued.caCert).publicKey)).toBe(true); // same agents' CA
      expect([held.socket.destroyed, held.socket.getPeerCertificate().fingerprint256]).toEqual([false, old]);
    } finally { held.socket.destroy(); } // a failure never leaves the socket holding Jest open
  });

  it('nothing re-issued: the same certificate keeps being presented (no needless context swap)', async () => {
    const a = await presented();
    await pki.ensureAgentPki();
    expect((await presented()).fingerprint256).toBe(a.fingerprint256);
  });
});
