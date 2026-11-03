// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The « Backend » termination of a domain (lot 1 of the agent's removal): the BACKEND ends the public TLS of every host
 * of the domain — CD passes the encrypted stream by SNI to the service's https junctions, without decrypting it (the
 * routing: hostPassthrough.ts). Stored as `Route.tlsPassthrough` on the domain's HTTP routes (`tlsTermination` keeps
 * MASTER / DISPATCHER: the edge that passes the stream — it gains no value). One choice for the domain: set on ALL its
 * live HTTP routes or on none — refused, each host's blockers named (passthroughGuard.ts), when one cannot. Clearing it
 * is always allowed. The termination state is only READ.
 */
import prisma from '../../config/database.js';
import traefikService from '../traefikService.js';
import { LIVE_ROUTE_WHERE } from '../traefik/liveRoutes.js';
import { passthroughBlockers, type PassthroughBlocker, type PassthroughContext } from '../traefik/passthroughGuard.js';

export interface HostPassthrough { routeId: string; host: string; tlsPassthrough: boolean; blockers: PassthroughBlocker[] }
export interface DomainPassthrough { enabled: boolean; partial: boolean; hosts: HostPassthrough[] }
export class DomainPassthroughError extends Error {
  constructor(public code: 'NOT_FOUND' | 'NO_HOST' | 'BLOCKED', message: string, public hosts: HostPassthrough[] = []) { super(message); }
}

async function load(domainId: string) {
  return prisma.domain.findUnique({
    where: { id: domainId },
    select: {
      id: true, name: true, traefikId: true, wafEnabled: true, tlsTermination: true, certificateType: true, traefik: { select: { role: true, parentId: true } },
      routes: { where: { ...LIVE_ROUTE_WHERE, type: 'HTTP' }, select: { id: true, type: true, subdomain: true, pathPrefix: true, tlsEnabled: true, tlsPassthrough: true, service: { select: { backends: { select: { backendId: true, protocol: true } } } } } },
    },
  });
}

/** The domain's HTTP hosts, each with its flag and what the matrix says (null: no such domain). */
export async function domainPassthrough(domainId: string): Promise<(DomainPassthrough & { traefikId: string | null }) | null> {
  const d = await load(domainId);
  if (!d) return null;
  const hosts = d.routes.map((r): HostPassthrough => {
    const ctx: PassthroughContext = {
      route: { id: r.id, type: r.type, subdomain: r.subdomain, pathPrefix: r.pathPrefix, tlsEnabled: r.tlsEnabled },
      domain: { wafEnabled: d.wafEnabled, tlsTermination: d.tlsTermination, certificateType: d.certificateType, traefik: d.traefik, otherRoutes: d.routes.filter((o) => o.id !== r.id) },
      junctions: r.service?.backends ?? [],
    };
    return { routeId: r.id, host: `${r.subdomain === '@' ? d.name : `${r.subdomain}.${d.name}`}${r.pathPrefix ?? ''}`, tlsPassthrough: r.tlsPassthrough, blockers: passthroughBlockers(ctx) };
  });
  const on = hosts.filter((h) => h.tlsPassthrough).length;
  return { enabled: hosts.length > 0 && on === hosts.length, partial: on > 0 && on < hosts.length, hosts, traefikId: d.traefikId };
}

/** Set the « Backend » termination on every HTTP host of the domain (all or none), or clear it; the instance regenerated. */
export async function setDomainPassthrough(domainId: string, enabled: boolean): Promise<DomainPassthrough> {
  const state = await domainPassthrough(domainId);
  if (!state) throw new DomainPassthroughError('NOT_FOUND', 'domain not found');
  if (enabled) {
    if (!state.hosts.length) throw new DomainPassthroughError('NO_HOST', 'The domain serves no active HTTP host: nothing to pass through');
    const blocked = state.hosts.filter((h) => h.blockers.length);
    if (blocked.length) throw new DomainPassthroughError('BLOCKED', `The backend cannot end the TLS of ${blocked.map((h) => h.host).join(', ')}`, blocked);
  }
  await prisma.route.updateMany({ where: enabled ? { id: { in: state.hosts.map((h) => h.routeId) } } : { domainId }, data: { tlsPassthrough: enabled } });
  if (state.traefikId) traefikService.autoApplyConfig(state.traefikId).catch((e) => console.error('[Passthrough] config apply failed:', (e as Error).message));
  const after = (await domainPassthrough(domainId))!;
  return { enabled: after.enabled, partial: after.partial, hosts: after.hosts };
}
