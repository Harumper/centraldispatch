// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — a certificate chain reported by a consumer must be what an ACME CA issued, not something it
 * made: the leaf is not self-signed, each certificate is signed by the next one (a CA), all are within
 * their validity, and the top of the chain is — or is signed by — a trusted root: the system store
 * (Let's Encrypt production) plus CERTS_ACME_CA_FILE (a private CA, or the Let's Encrypt STAGING roots
 * on a staging bench). Fail closed: anything else is refused.
 */
import tls from 'node:tls';
import fs from 'node:fs';
import { X509Certificate } from 'node:crypto';

export class UntrustedChainError extends Error {}

const PEM_BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
export const splitPem = (pem: string): X509Certificate[] => (pem.match(PEM_BLOCK) ?? []).map((b) => new X509Certificate(b));

let cache: { key: string; anchors: X509Certificate[] } | null = null;

/** The trusted roots: the system store + CERTS_ACME_CA_FILE (read at call time, cached per file). */
export function trustAnchors(): X509Certificate[] {
  const file = process.env.CERTS_ACME_CA_FILE ?? '';
  if (cache?.key === file) return cache.anchors;
  const extra = file ? splitPem(fs.readFileSync(file, 'utf8')) : [];
  cache = { key: file, anchors: [...tls.rootCertificates.flatMap(splitPem), ...extra] };
  return cache.anchors;
}

const signedBy = (child: X509Certificate, parent: X509Certificate) => child.checkIssued(parent) && child.verify(parent.publicKey);

/** Throws UntrustedChainError unless `pem` is a valid chain up to a trusted root. */
export function verifyChain(pem: string, now: Date = new Date(), anchors: X509Certificate[] = trustAnchors()): void {
  const chain = splitPem(pem);
  if (!chain.length) throw new UntrustedChainError('no certificate in the chain');
  if (signedBy(chain[0], chain[0])) throw new UntrustedChainError('the certificate is self-signed');
  for (const [i, c] of chain.entries()) {
    if (new Date(c.validFrom) > now || new Date(c.validTo) < now) throw new UntrustedChainError(`certificate ${i} of the chain is outside its validity`);
    if (i === 0) continue;
    if (!c.ca) throw new UntrustedChainError(`certificate ${i} of the chain is not a CA`);
    if (!signedBy(chain[i - 1], c)) throw new UntrustedChainError(`certificate ${i - 1} of the chain is not signed by the next one`);
  }
  const top = chain[chain.length - 1];
  if (!anchors.some((a) => a.fingerprint256 === top.fingerprint256 || signedBy(top, a))) {
    throw new UntrustedChainError('the chain does not lead to a trusted CA (system roots, CERTS_ACME_CA_FILE)');
  }
}
