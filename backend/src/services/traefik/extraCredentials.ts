// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Multi-provider L3 — direct-emission credentials of the domains an emitter issues for
 * (its own domains + its children's), loaded once per deploy / drift check and handed to
 * composeGenerator / staticDrift as `extraCredentials`. Pure collector + a Prisma loader.
 */
import prisma from '../../config/database.js';

export interface ScopeWithAcme { domains?: Array<{ certMode?: string | null; acmeCredentialId?: string | null }> | null; children?: Array<{ domains?: Array<{ certMode?: string | null; acmeCredentialId?: string | null }> | null }> | null }

/** Distinct credential ids of DNS_WILDCARD domains in scope that issue directly. */
export function directCredentialIds(scope: ScopeWithAcme): string[] {
  const all = [...(scope.domains ?? []), ...(scope.children ?? []).flatMap(c => c.domains ?? [])];
  return [...new Set(all.filter(d => d.certMode !== 'HTTP_PER_HOST' && d.acmeCredentialId).map(d => d.acmeCredentialId as string))];
}

export async function loadExtraCredentials(scope: ScopeWithAcme) {
  const ids = directCredentialIds(scope);
  if (ids.length === 0) return [];
  return prisma.dnsCredential.findMany({ where: { id: { in: ids }, isActive: true } });
}
