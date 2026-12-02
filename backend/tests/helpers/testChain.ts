// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — a real certificate chain for the tests: a CA root (the trust anchor a test installs with
 * CERTS_ACME_CA_FILE) and a leaf it signs for `names`; or a self-signed leaf (what must be refused).
 */
import { webcrypto } from 'node:crypto';
import * as x509 from '@peculiar/x509';

const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const;
const day = 86_400_000;
const keys = () => webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;
const san = (names: string[]) => new x509.SubjectAlternativeNameExtension(names.map((value) => ({ type: 'dns' as const, value })));

export async function testRoot(name = 'CN=Test ACME Root') {
  const k = await keys();
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '01', name, notBefore: new Date(Date.now() - day), notAfter: new Date(Date.now() + 365 * day), keys: k as never, signingAlgorithm: ALG,
    extensions: [new x509.BasicConstraintsExtension(true, undefined, true), new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true)],
  });
  return { pem: cert.toString('pem'), cert, keys: k };
}

/** A leaf for `names` signed by `root`; `chainPem` = leaf + root (as an ACME CA hands it, minus the real intermediate). */
export async function testLeaf(root: Awaited<ReturnType<typeof testRoot>>, names: string[], validDays = 60) {
  const k = await keys();
  const cert = await x509.X509CertificateGenerator.create({
    serialNumber: '0b', subject: `CN=${names[0]}`, issuer: root.cert.subject, notBefore: new Date(Date.now() - 1000), notAfter: new Date(Date.now() + validDays * day),
    signingKey: root.keys.privateKey as never, publicKey: k.publicKey as never, signingAlgorithm: ALG, extensions: [san(names), new x509.BasicConstraintsExtension(false)],
  });
  return { pem: cert.toString('pem'), chainPem: `${cert.toString('pem')}\n${root.pem}` };
}

export async function selfSignedLeaf(names: string[]) {
  const k = await keys();
  return (await x509.X509CertificateGenerator.createSelfSigned({ serialNumber: '0c', name: `CN=${names[0]}`, notBefore: new Date(Date.now() - 1000), notAfter: new Date(Date.now() + 60 * day), keys: k as never, signingAlgorithm: ALG, extensions: [san(names)] })).toString('pem');
}
