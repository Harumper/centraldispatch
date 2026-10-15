// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Track 2 brique 3 — trust anchors: what a backend's TLS is VERIFIED against (a private CA, or one pinned
 * certificate). Public material only: a PEM carrying a private key is refused outright — a key never enters
 * this store. Nothing here issues a certificate; the anchor is written inline into the service's
 * serversTransport (backendVerify.ts).
 */
import { X509Certificate } from 'crypto';
import prisma from '../../config/database.js';

export type AnchorKind = 'CA' | 'PIN';
export interface ParsedAnchor { pem: string; fingerprint: string; subject: string; notAfter: Date }
export type AnchorParse = { ok: true; anchor: ParsedAnchor } | { ok: false; error: string };

const CERT_BLOCK = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/;

/** Validate a PEM for a trust anchor: one certificate (the first block), never a key; a CA must be a CA. */
export function parseAnchorPem(raw: string, kind: AnchorKind): AnchorParse {
  if (/PRIVATE KEY/.test(raw)) return { ok: false, error: 'This PEM contains a private key — a trust anchor is a certificate only; the key must never be uploaded' };
  const block = CERT_BLOCK.exec(raw)?.[0];
  if (!block) return { ok: false, error: 'No PEM certificate found (-----BEGIN CERTIFICATE-----)' };
  let cert: X509Certificate;
  try { cert = new X509Certificate(block); } catch { return { ok: false, error: 'The certificate cannot be parsed' }; }
  if (kind === 'CA' && !cert.ca) return { ok: false, error: 'This certificate is not a CA (basicConstraints CA:FALSE) — pin it instead (kind PIN)' };
  return { ok: true, anchor: { pem: `${block}\n`, fingerprint: cert.fingerprint256, subject: cert.subject.replace(/\n/g, ', '), notAfter: new Date(cert.validTo) } };
}

export async function listAnchors() {
  return prisma.trustAnchor.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { junctions: true } } } });
}

/** Create, or return the existing anchor with the same certificate (fingerprint) — idempotent. */
export async function createAnchor(input: { name: string; kind: AnchorKind; pem: string }) {
  const parsed = parseAnchorPem(input.pem, input.kind);
  if (!parsed.ok) return parsed;
  const existing = await prisma.trustAnchor.findUnique({ where: { fingerprint: parsed.anchor.fingerprint } });
  if (existing) return { ok: true as const, anchor: existing, existed: true };
  const anchor = await prisma.trustAnchor.create({ data: { name: input.name, kind: input.kind, ...parsed.anchor } });
  return { ok: true as const, anchor, existed: false };
}

/** Delete an anchor nothing verifies against (in use → refused: removing it would silently drop a verification). */
export async function deleteAnchor(id: string): Promise<'deleted' | 'missing' | 'inUse'> {
  const a = await prisma.trustAnchor.findUnique({ where: { id }, include: { _count: { select: { junctions: true } } } });
  if (!a) return 'missing';
  if (a._count.junctions > 0) return 'inUse';
  await prisma.trustAnchor.delete({ where: { id } });
  return 'deleted';
}
