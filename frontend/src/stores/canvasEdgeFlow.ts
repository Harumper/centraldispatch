// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 3 — which Traefik metrics series an edge stands for.
 *
 * Every generated name is deterministic (see backend naming.ts, masterRoutingGenerator.ts,
 * routeGenerator.ts), so the edge can carry the exact filter the metrics endpoint needs:
 *  - Internet → Master ............ entrypoint `websecure` on the Master
 *  - Master → (WAF →) dispatcher .. service `service-dispatcher-<containerName>` on the Master
 *  - Traefik → domain ............. routers `router-<domainSlug>-root|-wildcard|-host-*` on the Master
 *                                   (dispatcher-owned domain) or the route routers on a standalone owner
 *  - domain → service ............. service `service-<routeSlug>-<id8>` on the domain's instance
 * Counters are cumulative: the panel derives requests/s from two readings.
 */
import type { Edge } from 'reactflow';
import type { TraefikInstance, Domain, Service } from '../types/models';

export interface FlowFilter { service?: string; routers?: string[]; entrypoint?: string }
/** Entities the flow panel can link to (actionable panel lot): the instance carrying the hop, the domain, the service. */
export interface FlowLinks { instanceId?: string; domainId?: string; serviceId?: string }
/** Delegation D4: how a CLIENT reads a Master hop — through its own dispatcher, isolated server-side (edge-metrics). */
export interface ClientEdge { instanceId: string; hop: 'dispatcher' | 'domain'; domainId?: string }
export interface EdgeFlowSelection { instanceId: string; instanceName: string; filter: FlowFilter; title: string; subtitle: string; links: FlowLinks; edge?: ClientEdge }

/** Mirror of backend `domainSlug`: dashes doubled, dots → dashes (collision-free). */
export const domainSlug = (name: string): string => name.replace(/-/g, '--').replace(/\./g, '-');
/** Mirror of routeGenerator: `router-<slug>-<id8>` / `service-<slug>-<id8>`. */
export const routeSlug = (routeName: string): string => routeName.toLowerCase().replace(/[^a-z0-9]/g, '-');
const id8 = (id: string) => id.slice(0, 8);

export function withFlow(edge: Edge, flow: EdgeFlowSelection | null): Edge {
  if (flow) edge.data = { ...(edge.data ?? {}), flow };
  return edge;
}

export function internetFlow(master: TraefikInstance): EdgeFlowSelection {
  return { instanceId: master.id, instanceName: master.name, filter: { entrypoint: 'websecure' }, title: `Internet → ${master.name}`, subtitle: 'entrypoint websecure', links: { instanceId: master.id } };
}

/** Master → dispatcher hop (direct or through the WAF): the Master's dispatcher service. */
export function dispatcherFlow(child: TraefikInstance): EdgeFlowSelection | null {
  if (!child.parentId) return null;
  const service = `service-dispatcher-${child.containerName}`;
  return { instanceId: child.parentId, instanceName: child.name, filter: { service }, title: `→ ${child.name}`, subtitle: service, links: { instanceId: child.id }, edge: { instanceId: child.id, hop: 'dispatcher' } };
}

/** Traefik → domain: the routers carrying this domain, on the instance that evaluates them. */
export function domainFlow(domain: Domain, owner: TraefikInstance | undefined, services: Service[]): EdgeFlowSelection | null {
  if (!owner) return null;
  if (owner.parentId) {
    const slug = domainSlug(domain.name);
    return { instanceId: owner.parentId, instanceName: owner.name, filter: { routers: [`router-${slug}-root`, `router-${slug}-wildcard`, `router-${slug}-host-*`] }, title: domain.name, subtitle: `routers router-${slug}-*`, links: { domainId: domain.id, instanceId: owner.id }, edge: { instanceId: owner.id, hop: 'domain', domainId: domain.id } };
  }
  const routers = services.flatMap(s => (s.routes ?? []).filter(r => r.domainId === domain.id && r.name && r.id).map(r => `router-${routeSlug(r.name)}-${id8(r.id)}`));
  if (routers.length === 0) return null;
  return { instanceId: owner.id, instanceName: owner.name, filter: { routers }, title: domain.name, subtitle: routers.length === 1 ? routers[0] : `${routers.length} routers`, links: { domainId: domain.id, instanceId: owner.id } };
}

/** Domain → service: the route's service on the domain's dispatcher. */
export function serviceFlow(service: Service, domainId: string, owner: TraefikInstance | undefined): EdgeFlowSelection | null {
  const route = service.routes?.find(r => r.domainId === domainId);
  if (!route?.name || !route.id || !owner) return null;
  const name = `service-${routeSlug(route.name)}-${id8(route.id)}`;
  return { instanceId: owner.id, instanceName: owner.name, filter: { service: name }, title: service.name, subtitle: name, links: { serviceId: service.id, domainId } };
}

/** The flow a clicked edge stands for, if any (edges without a Traefik counterpart → null). */
export function flowSelectionFor(edge: { data?: unknown }): EdgeFlowSelection | null {
  const flow = (edge.data as { flow?: EdgeFlowSelection } | undefined)?.flow;
  return flow ?? null;
}
