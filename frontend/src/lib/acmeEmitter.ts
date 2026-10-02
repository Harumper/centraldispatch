// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Mirror of backend `isAcmeEmitter` (services/traefik/acmeEmitter.ts): which
 * instances receive the certResolver + the OVH_* emission credential.
 *  - internal dispatcher (DISPATCHER with a parent) → never;
 *  - MASTER → always; standalone instance → iff an HTTPS entrypoint has a resolver.
 */
export interface AcmeEmitterLike {
  role: string;
  parentId?: string | null;
  entryPoints?: Array<{ routingMode: string; certResolver?: string | null }> | null;
}

export function isAcmeEmitter(instance: AcmeEmitterLike): boolean {
  const isInternalDispatcher = instance.role === 'DISPATCHER' && !!instance.parentId;
  const hasHttpsEntryPoint = instance.entryPoints?.some(ep => ep.routingMode === 'HTTPS' && !!ep.certResolver) ?? false;
  return !isInternalDispatcher && (instance.role === 'MASTER' || hasHttpsEntryPoint);
}
