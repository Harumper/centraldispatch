// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * EXP02-ACME — single source of truth for "does this instance EMIT ACME?".
 *
 * Root cause of EXP-02: OVH cred injection (composeGenerator.buildDnsEnvVars) and
 * certResolver emission (staticConfigGenerator) used TWO different criteria, so
 * the creds were injected into 10 internal dispatchers that never do ACME. This
 * predicate is the ONE gate both generators import — divergence is now
 * structurally impossible, not just fixed at one site.
 *
 * Predicate (identical to the former inline gate at staticConfigGenerator.ts:163-166):
 *  - an internal dispatcher (DISPATCHER with a parent) is HTTP-only → NEVER emits;
 *  - otherwise a MASTER always emits — unless it serves CD's certificates as files (lot 2) —
 *    and a standalone instance emits iff it has an HTTPS entry point bound to a certResolver.
 */
export interface AcmeEmitterInstance {
  role: string;
  parentId: string | null;
  entryPoints?: Array<{ routingMode: string; certResolver?: string | null }>;
}

/**
 * Certificate socle, lot 2: a Master whose certificates come from CD (masterTlsSource = CD_FILES)
 * serves FILES — it is not an ACME emitter any more (no resolver, no DNS credential, no acme.json).
 */
export function masterServesFiles(instance: { role: string }, settings?: { masterTlsSource?: string | null } | null): boolean {
  return instance.role === 'MASTER' && settings?.masterTlsSource === 'CD_FILES';
}

/** Lot C1 — the TLS source a Master CONTAINER was created with (its static config: resolvers or files). */
export const TLS_SOURCE_LABEL = 'centraldispatch.tls-source';

export function isAcmeEmitter(instance: AcmeEmitterInstance, settings?: { masterTlsSource?: string | null } | null): boolean {
  if (masterServesFiles(instance, settings)) return false;
  const isInternalDispatcher = instance.role === 'DISPATCHER' && !!instance.parentId;
  const hasHttpsEntryPoint = instance.entryPoints?.some(
    ep => ep.routingMode === 'HTTPS' && !!ep.certResolver
  ) ?? false;
  return !isInternalDispatcher && (instance.role === 'MASTER' || hasHttpsEntryPoint);
}
