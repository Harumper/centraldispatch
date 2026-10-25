// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * P1 v2-c finishing — the backends an operator's perimeter USES but that are not granted to it yet, PROPOSED to the
 * administrator (nothing is written here: a grant is only ever created by the admin's confirmation, PUT …/backend-grants).
 * Used = a junction of one of its services in scope, or the host:port a TCP / UDP route in scope targets (parsed like the
 * Traefik generator does), the two deduplicated. Exclusive vs shared reuses the ONE rule of the perimeter — utils/scope.ts
 * scopeWhere.backend on the account's instances and ownership, without grants (the rule the migration's prefill mirrors):
 * exclusive → FULL suggested, otherwise → LOCKED. That rule is junction-based: a backend only reached by a route URL is
 * never exclusive by it — suggested LOCKED (the conservative side).
 */
import net from 'node:net';
import type { Prisma } from '@prisma/client';
import prisma from '../../config/database.js';
import { scopeWhere, withScope, type Scope } from '../../utils/scope.js';
import { parseServiceAddress } from '../../services/traefik/tcpUdpRouteGenerator.js';

export interface SuggestedGrant {
  backendId: string; name: string; host: string; exclusive: boolean; hostIsName: boolean;
  suggestedMode: 'FULL' | 'LOCKED'; via: Array<'junction' | 'routeUrl'>;
}

export async function suggestedGrants(userId: string): Promise<SuggestedGrant[]> {
  const instanceIds = (await prisma.userInstanceGrant.findMany({ where: { userId }, select: { traefikId: true } })).map((g) => g.traefikId);
  if (instanceIds.length === 0) return [];
  const perimeter: Scope = { instanceIds, ownerId: userId }; // no grantee: the exclusivity rule itself, not the grants
  const granted = new Set((await prisma.backendAccessGrant.findMany({ where: { userId }, select: { backendId: true } })).map((g) => g.backendId));
  const via = new Map<string, Set<'junction' | 'routeUrl'>>();
  const add = (id: string, how: 'junction' | 'routeUrl') => { if (!granted.has(id)) via.set(id, (via.get(id) ?? new Set()).add(how)); };

  const junctions = await prisma.serviceBackend.findMany({ where: { service: scopeWhere.service(perimeter) }, select: { backendId: true } });
  for (const j of junctions) add(j.backendId, 'junction');
  const routes = await prisma.route.findMany({ where: withScope<Prisma.RouteWhereInput>({ type: { in: ['TCP', 'UDP'] } }, scopeWhere.route(perimeter)), select: { serviceUrl: true } });
  for (const r of routes) {
    const host = parseServiceAddress(r.serviceUrl)?.host;
    const backend = host ? await prisma.backend.findFirst({ where: { host: { equals: host, mode: 'insensitive' } }, select: { id: true } }) : null;
    if (backend) add(backend.id, 'routeUrl'); // a URL host without a backend row cannot be granted: nothing to propose
  }
  if (via.size === 0) return [];

  const ids = [...via.keys()];
  const exclusive = new Set((await prisma.backend.findMany({ where: withScope({ id: { in: ids } }, scopeWhere.backend(perimeter)), select: { id: true } })).map((b) => b.id));
  const rows = await prisma.backend.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, host: true }, orderBy: { name: 'asc' } });
  return rows.map((b) => ({
    backendId: b.id, name: b.name, host: b.host, exclusive: exclusive.has(b.id), hostIsName: !net.isIPv4(b.host),
    suggestedMode: exclusive.has(b.id) ? 'FULL' : 'LOCKED', via: [...via.get(b.id)!].sort(),
  }));
}
