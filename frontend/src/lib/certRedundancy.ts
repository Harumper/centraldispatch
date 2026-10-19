// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * An inventory certificate « redundant · covered » — PURE, display only (the engine is untouched: the row still
 * exists and its renewal still fails). A FAILING row is relabelled ONLY when another certificate of the SAME owner
 * and directory, itself VALID or EXPIRING, covers ALL its names, AND that covering certificate is shown to be served:
 *  - exactly, when the Masters' tls.yml are known (CD_FILES): a served file carries its fingerprint
 *    (`<name>-<fingerprint[0:12]>.crt`) → proof « exact »;
 *  - otherwise (Traefik's own ACME, or not found in the files): the domain's live check on :443 is OK / EXPIRING →
 *    proof « domainCheck » (what is served for that name is healthy; which row it is cannot be told).
 * Anything else keeps its real state — never a real failure masked.
 */
import type { CertCheckStatus } from '../types/models';
import type { CertManagerStatus, ManagedCertificate } from '../services/certManagerApi';

/** A name is covered by a set: the same name, or a one-label wildcard of it (the app's single coverage rule). */
export function nameCovered(names: readonly string[], name: string): boolean {
  const n = name.toLowerCase();
  return names.some((w) => {
    const x = w.toLowerCase();
    if (x === n) return true;
    if (!x.startsWith('*.')) return false;
    const suffix = x.slice(1); // ".example.net"
    return n.endsWith(suffix) && n.length > suffix.length && !n.slice(0, n.length - suffix.length).includes('.');
  });
}

/** Every certificate file the Masters serve (their tls.yml), or null when none is known (Traefik's own ACME). */
export function servedFilesOf(status: CertManagerStatus | undefined): string[] | null {
  const lists = Object.values(status?.state?.summary?.servedByMaster ?? {}).filter((l): l is string[] => Array.isArray(l));
  return lists.length ? lists.flat() : null;
}

export type RedundancyProof = 'exact' | 'domainCheck';
export interface Redundant { covering: ManagedCertificate; proof: RedundancyProof }
export interface RedundancyContext {
  all: readonly ManagedCertificate[];
  servedFiles: readonly string[] | null;
  /** The domain's live check on :443 (Domain.certCheckStatus), by domain id. */
  domainCheck: (domainId: string) => CertCheckStatus | null | undefined;
}

const SERVED_HEALTHY: ReadonlySet<string> = new Set(['OK', 'EXPIRING']);
const servesFingerprint = (files: readonly string[], fp: string) => !!fp && files.some((f) => f.endsWith(`-${fp.slice(0, 12)}.crt`));

export function redundantCover(cert: ManagedCertificate, ctx: RedundancyContext): Redundant | null {
  if (cert.state !== 'FAILING') return null;
  const covering = ctx.all.filter((c) => c.id !== cert.id && c.directory === cert.directory && c.owner.kind === cert.owner.kind
    && c.owner.consumerId === cert.owner.consumerId && (c.state === 'VALID' || c.state === 'EXPIRING')
    && cert.names.every((n) => nameCovered(c.names, n)));
  if (!covering.length) return null;
  if (ctx.servedFiles) {
    const exact = covering.find((c) => servesFingerprint(ctx.servedFiles!, c.fingerprint));
    if (exact) return { covering: exact, proof: 'exact' };
  }
  const domainId = cert.cran.domain?.id;
  if (domainId && SERVED_HEALTHY.has(String(ctx.domainCheck(domainId) ?? ''))) return { covering: covering[0], proof: 'domainCheck' };
  return null;
}

/** Every redundant row of an inventory, by id (one pass for the lists, the counters and the posture). */
export function redundantRows(ctx: RedundancyContext): Map<string, Redundant> {
  const out = new Map<string, Redundant>();
  for (const c of ctx.all) { const r = redundantCover(c, ctx); if (r) out.set(c.id, r); }
  return out;
}
