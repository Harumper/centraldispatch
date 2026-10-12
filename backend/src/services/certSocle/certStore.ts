// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Certificate socle — the IssuedCertificate store. One row per (name set, ACME directory),
 * updated in place on renewal. The public chain is stored as is; the private key ONLY in CENTRAL
 * custody, encrypted with the same AES-256-GCM helper as the DNS credentials (utils/encryption.ts,
 * ENCRYPTION_KEY) — an ISOLATED row never carries a key. Rows ride along in the usual DB backup.
 */
import { X509Certificate, createHash } from 'node:crypto';
import prisma from '../../config/database.js';
import { encrypt, decrypt } from '../../utils/encryption.js';
import { nameKeyOf, normalizeNames } from './certNames.js';

export type Custody = 'ISOLATED' | 'CENTRAL';
export type Challenge = 'DNS01' | 'HTTP01';

export interface LeafFacts { fingerprint: string; notBefore: Date; notAfter: Date }

/** Facts of the LEAF (first PEM block of the chain). */
export function leafFacts(chainPem: string): LeafFacts {
  const first = chainPem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  if (!first) throw new Error('no certificate in the chain');
  const x = new X509Certificate(first);
  return { fingerprint: createHash('sha256').update(x.raw).digest('hex'), notBefore: new Date(x.validFrom), notAfter: new Date(x.validTo) };
}

export interface SaveInput { names: string[]; directory: string; challenge: Challenge; custody: Custody; certificate: string; privateKey?: string | null; consumerId?: string | null }

export async function saveIssued(input: SaveInput) {
  const names = normalizeNames(input.names);
  const nameKey = nameKeyOf(names);
  const facts = leafFacts(input.certificate);
  let keyEnc: string | null = null;
  if (input.custody === 'CENTRAL') {
    if (!input.privateKey) throw new Error('CENTRAL custody needs the private key');
    keyEnc = encrypt(input.privateKey);
    if (!keyEnc) throw new Error('failed to encrypt the certificate key (ENCRYPTION_KEY)');
  }
  const data = {
    names, challenge: input.challenge, custody: input.custody, certPem: input.certificate, keyEnc, ...facts,
    consumerId: input.consumerId ?? null, renewFailures: 0, nextAttemptAt: null, lastError: null,
  };
  const owner = input.consumerId ?? ''; // lot C3: one row per holder — never shared between CD and a consumer, nor between consumers
  return prisma.issuedCertificate.upsert({ where: { nameKey_directory_owner: { nameKey, directory: input.directory, owner } }, create: { nameKey, directory: input.directory, owner, ...data }, update: data });
}

/** The decrypted private key of a CENTRAL row; null for an ISOLATED one. Throws if it cannot be decrypted. */
export function centralKey(row: { custody: string; keyEnc: string | null }): string | null {
  if (row.custody !== 'CENTRAL' || !row.keyEnc) return null;
  const key = decrypt(row.keyEnc);
  if (!key) throw new Error('certificate key cannot be decrypted (ENCRYPTION_KEY changed?)');
  return key;
}

/** Record a failed renewal: exponential backoff (6 h, 12 h, 24 h, then every 48 h). */
export async function recordRenewalFailure(id: string, failures: number, error: string, now: Date = new Date()) {
  const hours = Math.min(6 * 2 ** failures, 48);
  return prisma.issuedCertificate.update({ where: { id }, data: { renewFailures: failures + 1, lastError: error.slice(0, 500), nextAttemptAt: new Date(now.getTime() + hours * 3_600_000) } });
}
