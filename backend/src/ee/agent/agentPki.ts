// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the agents' private X.509 CA (ECDSA P-256), created on first use and
 * kept in the database (key AES-GCM encrypted with ENCRYPTION_KEY). It signs:
 *  - the server certificate of the agent port (SANs = agentServerNames(), re-issued when they change);
 *  - each agent's CLIENT certificate, from a CSR made ON the backend (its key never leaves it),
 *    identity = CN + URI SAN of its consumer id, extended key usage clientAuth only.
 * Agents pin this CA (shipped in their registration command); nothing relies on the public PKI.
 */
import { webcrypto, createHash, randomBytes, X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import * as x509 from '@peculiar/x509';
import prisma from '../../config/database.js';
import { encrypt, decrypt } from '../../utils/encryption.js';
import { agentServerNames, agentUri, CA_YEARS, CLIENT_CERT_DAYS, SERVER_CERT_DAYS } from './agentConstants.js';

x509.cryptoProvider.set(webcrypto as unknown as Crypto);
const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const subtle = webcrypto.subtle;
const DAY = 86_400_000;

export class CsrRefusedError extends Error {}

const serial = () => `01${randomBytes(15).toString('hex')}`;
const pem = (label: string, der: ArrayBuffer) => `-----BEGIN ${label}-----\n${Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n')}\n-----END ${label}-----\n`;
const der = (p: string) => Buffer.from(p.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''), 'base64');
/** SHA-256 of the certificate DER, lower-case hex — how an agent is recognised on the channel. */
export const fingerprintOf = (certPem: string) => createHash('sha256').update(new X509Certificate(certPem).raw).digest('hex');
export const normalizeFingerprint = (f: string) => f.replace(/:/g, '').toLowerCase();

async function exportKey(key: webcrypto.CryptoKey): Promise<string> { return pem('PRIVATE KEY', await subtle.exportKey('pkcs8', key)); }
async function importKey(keyPem: string): Promise<webcrypto.CryptoKey> { return subtle.importKey('pkcs8', der(keyPem), ALG, false, ['sign']); }

async function newCa() {
  const keys = await subtle.generateKey(ALG, true, ['sign', 'verify']);
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: serial(), name: 'CN=CentralDispatch agent CA', notBefore: new Date(now - 60_000), notAfter: new Date(now + CA_YEARS * 365 * DAY),
    keys: keys as unknown as CryptoKeyPair, signingAlgorithm: ALG,
    extensions: [new x509.BasicConstraintsExtension(true, 0, true), new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true), await x509.SubjectKeyIdentifierExtension.create(keys.publicKey as unknown as CryptoKey)],
  });
  return { caCert: cert.toString('pem'), caKey: await exportKey(keys.privateKey) };
}

async function issue(caCertPem: string, caKeyPem: string, o: { subject: string; publicKey: CryptoKey; days: number; eku: string; san: x509.JsonGeneralName[] }): Promise<string> {
  const ca = new x509.X509Certificate(caCertPem);
  const now = Date.now();
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: serial(), subject: o.subject, issuer: ca.subject, notBefore: new Date(now - 60_000), notAfter: new Date(now + o.days * DAY),
    publicKey: o.publicKey, signingKey: await importKey(caKeyPem) as unknown as CryptoKey, signingAlgorithm: ALG,
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature | x509.KeyUsageFlags.keyAgreement, true),
      new x509.ExtendedKeyUsageExtension([o.eku]),
      new x509.SubjectAlternativeNameExtension(o.san),
      await x509.AuthorityKeyIdentifierExtension.create(ca),
    ],
  });
  return cert.toString('pem');
}

async function newServerCert(caCert: string, caKey: string, names: string[]) {
  const keys = await subtle.generateKey(ALG, true, ['sign', 'verify']);
  const cert = await issue(caCert, caKey, { subject: 'CN=CentralDispatch agent endpoint', publicKey: keys.publicKey as unknown as CryptoKey, days: SERVER_CERT_DAYS, eku: x509.ExtendedKeyUsage.serverAuth, san: names.map((value) => ({ type: isIP(value) ? 'ip' as const : 'dns' as const, value })) });
  return { serverCert: cert, serverKey: await exportKey(keys.privateKey) };
}

export interface AgentTls { caCert: string; serverCert: string; serverKey: string }

/** Lot agent-4 — told when the endpoint certificate is re-issued, so the LIVE agent port takes it (agentServer). */
const reissuedListeners = new Set<() => void>();
export function onEndpointReissued(fn: () => void): () => void {
  reissuedListeners.add(fn);
  return () => { reissuedListeners.delete(fn); };
}

/** The CA and the server certificate, created on first use; the server certificate follows agentServerNames(). */
export async function ensureAgentPki(): Promise<AgentTls> {
  const names = agentServerNames();
  const row = await prisma.agentPki.findUnique({ where: { id: 'default' } });
  if (!row) {
    const { caCert, caKey } = await newCa();
    const { serverCert, serverKey } = await newServerCert(caCert, caKey, names);
    try {
      await prisma.agentPki.create({ data: { caCert, caKeyEnc: encrypt(caKey)!, serverCert, serverKeyEnc: encrypt(serverKey)!, serverNames: names } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return ensureAgentPki(); // created concurrently: use that one
      throw e;
    }
    console.log(`[Agent] private CA created; endpoint certificate for ${names.join(', ')}`);
    return { caCert, serverCert, serverKey };
  }
  const caKey = decrypt(row.caKeyEnc)!;
  const expiresSoon = new Date(new X509Certificate(row.serverCert).validTo).getTime() - Date.now() < 30 * DAY;
  if (row.serverNames.join() !== names.join() || expiresSoon) {
    const { serverCert, serverKey } = await newServerCert(row.caCert, caKey, names);
    await prisma.agentPki.update({ where: { id: 'default' }, data: { serverCert, serverKeyEnc: encrypt(serverKey)!, serverNames: names } });
    console.log(`[Agent] endpoint certificate re-issued for ${names.join(', ')}`);
    for (const fn of reissuedListeners) fn();
    return { caCert: row.caCert, serverCert, serverKey };
  }
  return { caCert: row.caCert, serverCert: row.serverCert, serverKey: decrypt(row.serverKeyEnc)! };
}

/** Sign an agent's CSR (ECDSA P-256 only, self-signature checked). The CSR's subject is ignored: CD sets the identity. */
export async function signAgentCsr(csrPem: string, consumerId: string): Promise<{ certPem: string; fingerprint: string; notAfter: Date }> {
  if (/PRIVATE KEY/.test(csrPem)) throw new CsrRefusedError('a private key must never be sent');
  let csr: x509.Pkcs10CertificateRequest;
  try { csr = new x509.Pkcs10CertificateRequest(csrPem); } catch { throw new CsrRefusedError('not a PKCS#10 request'); }
  const alg = csr.publicKey.algorithm as { name?: string; namedCurve?: string };
  if (alg.name !== 'ECDSA' || alg.namedCurve !== 'P-256') throw new CsrRefusedError('an ECDSA P-256 key is expected');
  if (!(await csr.verify())) throw new CsrRefusedError('bad CSR signature');
  const row = await prisma.agentPki.findUniqueOrThrow({ where: { id: 'default' } });
  const certPem = await issue(row.caCert, decrypt(row.caKeyEnc)!, {
    subject: `CN=${consumerId}`, publicKey: await csr.publicKey.export(ALG, ['verify']) as unknown as CryptoKey, days: CLIENT_CERT_DAYS,
    eku: x509.ExtendedKeyUsage.clientAuth, san: [{ type: 'url', value: agentUri(consumerId) }],
  });
  return { certPem, fingerprint: fingerprintOf(certPem), notAfter: new Date(new X509Certificate(certPem).validTo) };
}
