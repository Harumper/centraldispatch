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
 *  - otherwise a MASTER always emits, and a standalone instance emits iff it has an
 *    HTTPS entry point bound to a certResolver.
 */
export interface AcmeEmitterInstance {
  role: string;
  parentId: string | null;
  entryPoints?: Array<{ routingMode: string; certResolver?: string | null }>;
}

export function isAcmeEmitter(instance: AcmeEmitterInstance): boolean {
  const isInternalDispatcher = instance.role === 'DISPATCHER' && !!instance.parentId;
  const hasHttpsEntryPoint = instance.entryPoints?.some(
    ep => ep.routingMode === 'HTTPS' && !!ep.certResolver
  ) ?? false;
  return !isInternalDispatcher && (instance.role === 'MASTER' || hasHttpsEntryPoint);
}
