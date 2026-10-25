// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation — the cascade of a SCOPED delete respects exclusivity, not only the targeted row:
 *  - a sub-resource exclusive to the deleted subtree (a service whose every route goes, a backend
 *    whose every service goes) is deleted with it;
 *  - a sub-resource shared with anything else is only DETACHED (its link goes, it survives) — a
 *    cascade never takes a resource that belongs to another perimeter.
 * Unscoped (admin) deletes keep their historical cascade; these helpers are only called with a scope.
 * A remote (VPN) backend is never purged here: it is deleted through the VPN module, which revokes it.
 */
import prisma from '../config/database.js';

/** Services whose routes are ALL on this domain (and that have at least one). */
export async function servicesExclusiveToDomain(domainId: string): Promise<string[]> {
  const rows = await prisma.service.findMany({
    where: { routes: { some: { domainId }, every: { domainId } } }, select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * Local backends whose services are ALL in `serviceIds` (and that have at least one). P1 v2 — for a scoped operator
 * (`grantee`), only the ones granted to it FULL: a PORT_SCOPED / LOCKED backend is never deleted by it, even when its
 * services happen to be the only users left.
 */
export async function backendsExclusiveTo(serviceIds: string[], grantee?: string): Promise<string[]> {
  if (serviceIds.length === 0) return [];
  const rows = await prisma.backend.findMany({
    where: {
      meshNodeId: null, services: { some: { serviceId: { in: serviceIds } }, every: { serviceId: { in: serviceIds } } },
      ...(grantee ? { accessGrants: { some: { userId: grantee, mode: 'FULL' } } } : {}),
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * Deletes the candidate backends that are now unreferenced. The « still unused » test IS the WHERE
 * clause (one statement): a backend that kept or gained a junction survives.
 */
export async function purgeDetachedBackends(backendIds: string[]): Promise<number> {
  if (backendIds.length === 0) return 0;
  const { count } = await prisma.backend.deleteMany({ where: { id: { in: backendIds }, meshNodeId: null, services: { none: {} } } });
  if (count > 0) console.log(`[Delegation] Scoped delete purged ${count} exclusive backend(s)`);
  return count;
}

/** What a scoped domain delete takes with it, computed BEFORE the delete. */
export async function domainCascade(domainId: string, grantee?: string): Promise<{ serviceIds: string[]; backendIds: string[] }> {
  const serviceIds = await servicesExclusiveToDomain(domainId);
  return { serviceIds, backendIds: await backendsExclusiveTo(serviceIds, grantee) };
}
