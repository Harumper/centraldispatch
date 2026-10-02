// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas Lot 2 — edges carry the state of their DOWNSTREAM node.
 *
 *  healthy → the family colour, animated (an animated edge means traffic can flow);
 *  down    → grey, static (stopped / errored instance, offline or unreachable service,
 *            inert domain without a route);
 *  unknown → the family colour, static (PENDING instance, UNKNOWN / MAINTENANCE service).
 * A stopped upstream therefore reads as the root cause: every edge below it is off.
 * Pure: the WAF runtime (react-query) is not known here, so the two WAF hops take the
 * state of the dispatcher they protect.
 */
import type { TraefikStatus, ServiceStatus } from '../types/models';
import { unreachableBackends } from '../lib/nodeState';

export type EdgeState = 'healthy' | 'down' | 'unknown';
/** Option B: ONE colour per state, none per family — an edge is its state, nothing else. */
export const EDGE_HEALTHY_COLOR = '#38bdf8';
export const EDGE_UNKNOWN_COLOR = '#94a3b8';
export const EDGE_DOWN_COLOR = '#6b7280';

export function instanceEdgeState(instance: { status?: TraefikStatus | null } | undefined): EdgeState {
  if (!instance) return 'unknown';
  if (instance.status === 'RUNNING') return 'healthy';
  if (instance.status === 'STOPPED' || instance.status === 'ERROR') return 'down';
  return 'unknown';
}

/** A domain is served only if its instance runs AND it has at least one route (the Master emits nothing otherwise). */
export function domainEdgeState(domain: { routes?: unknown[] | null; _count?: { routes?: number } | null }, instance: { status?: TraefikStatus | null } | undefined): EdgeState {
  const routes = domain._count?.routes ?? domain.routes?.length ?? 0;
  if (routes === 0) return 'down';
  return instanceEdgeState(instance);
}

export function serviceEdgeState(service: { status?: ServiceStatus | null; backends?: Array<{ backend?: { reachable?: boolean } | null }> | null }): EdgeState {
  if (unreachableBackends(service.backends ?? []).length > 0) return 'down';
  if (service.status === 'ONLINE') return 'healthy';
  if (service.status === 'OFFLINE') return 'down';
  return 'unknown';
}

/** Grouped services: healthy if any flows, down if none can, unknown otherwise. */
export function serviceGroupEdgeState(services: Array<Parameters<typeof serviceEdgeState>[0]>): EdgeState {
  const states = services.map(serviceEdgeState);
  if (states.some(s => s === 'healthy')) return 'healthy';
  if (states.length > 0 && states.every(s => s === 'down')) return 'down';
  return 'unknown';
}

export function edgeAppearance(state: EdgeState): { stroke: string; animated: boolean } {
  if (state === 'down') return { stroke: EDGE_DOWN_COLOR, animated: false };
  if (state === 'unknown') return { stroke: EDGE_UNKNOWN_COLOR, animated: false };
  return { stroke: EDGE_HEALTHY_COLOR, animated: true };
}
