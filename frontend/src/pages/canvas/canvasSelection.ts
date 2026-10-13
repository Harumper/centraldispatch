// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas — what a detail window shows (container node, edge flow, domain node or service node)
 * and WHERE it opens: the node's DOM wrapper (`.react-flow__node[data-id]`) or a virtual element
 * at the click point for an edge (an edge's box spans its whole path). Pure helpers; the window
 * state lives in useCanvasWindows.
 */
import { statsSelectionFor, type StatsSelection } from './nodeStats';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { nodeDestination } from '../../lib/canvasNavigation';
import type { CertMode, LocalCheckStatus, CertCheckStatus, ServiceStatus } from '../../types/models';

export interface DomainPopoverData {
  id: string; name: string; certificateType: string; certMode: CertMode | null; localZone: boolean;
  localCheckStatus: LocalCheckStatus | null; localCheckedAt: string | null;
  certCheckStatus: CertCheckStatus | null; certNotAfter: string | null; certError: string | null;
  routeCount: number | undefined; flow: EdgeFlowSelection | null; destination: string;
}
export interface ServiceBackendRow { host: string; port: number; reachable: boolean | undefined; lastError: string | null; weight: number }
export interface ServicePopoverData {
  id: string; name: string; status: ServiceStatus; host: string | null; port: number | null;
  loadBalancer: boolean; lbStrategy: string | null; backends: ServiceBackendRow[];
  flow: EdgeFlowSelection | null; destination: string;
}
export type PopoverSelection =
  | { kind: 'container'; sel: StatsSelection }
  | { kind: 'flow'; sel: EdgeFlowSelection }
  | { kind: 'domain'; sel: DomainPopoverData }
  | { kind: 'service'; sel: ServicePopoverData }
  | { kind: 'internet' } // G2: local latency + optional Globalping world latency
  | { kind: 'certManager' } // part B: cd-certs (its status, read)
  | { kind: 'ca'; sel: { directory: string | null } }; // part B: the CA cd-certs issues from
/** Anything with a screen rectangle: a DOM element or a virtual click point. */
export interface Anchor { getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number } }

type NodeLike = { type?: string; data: Record<string, unknown> };
type ClickLike = { clientX: number; clientY: number; currentTarget?: unknown };

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Node → popover selection (null for the service group only). Domain data comes from either node type. */
export function popoverSelectionFor(node: NodeLike): PopoverSelection | null {
  if (node.type === 'silhouetteNode' || node.data.silhouette) return null; // delegation: structure only, no panel
  const stats = statsSelectionFor(node);
  if (stats) return { kind: 'container', sel: stats };
  const d = node.data;
  const flow = (d.flow as EdgeFlowSelection | undefined) ?? null;
  if (node.type === 'domainNode' || node.type === 'domainBlockNode') {
    const count = d._count as { routes?: number } | undefined;
    return { kind: 'domain', sel: {
      id: String(d.id), name: String(d.name), certificateType: String(d.certificateType ?? ''), certMode: (d.certMode as CertMode | undefined) ?? null,
      localZone: !!d.localZone, localCheckStatus: (d.localCheckStatus as LocalCheckStatus | undefined) ?? null, localCheckedAt: str(d.localCheckedAt),
      certCheckStatus: (d.certCheckStatus as CertCheckStatus | undefined) ?? null, certNotAfter: str(d.certNotAfter), certError: str(d.certError),
      routeCount: (d.routeCount as number | undefined) ?? count?.routes ?? (d.routes as unknown[] | undefined)?.length,
      flow, destination: nodeDestination(node) ?? `/domains/${String(d.id)}`,
    } };
  }
  if (node.type === 'serviceNode') {
    type B = { port: number; weight: number; backend?: { host?: string; reachable?: boolean; lastError?: string | null } | null };
    return { kind: 'service', sel: {
      id: String(d.id), name: String(d.name), status: (d.status as ServiceStatus) ?? 'UNKNOWN', host: str(d.host), port: typeof d.port === 'number' ? d.port : null,
      loadBalancer: !!d.loadBalancer, lbStrategy: str(d.lbStrategy),
      backends: ((d.backends as B[] | undefined) ?? []).map(b => ({ host: b.backend?.host ?? '?', port: b.port, reachable: b.backend?.reachable, lastError: b.backend?.lastError ?? null, weight: b.weight })),
      flow, destination: nodeDestination(node) ?? `/services/${String(d.id)}`,
    } };
  }
  if (node.type === 'internetNode') return { kind: 'internet' };
  if (node.type === 'certManagerNode') return { kind: 'certManager' };
  if (node.type === 'caNode') return { kind: 'ca', sel: { directory: str(d.directory) } };
  return null;
}

export function pointAnchor(e: ClickLike): Anchor {
  const { clientX: x, clientY: y } = e;
  return { getBoundingClientRect: () => ({ x, y, width: 0, height: 0, top: y, left: x, right: x, bottom: y }) };
}

const escapeAttr = (id: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&'));

export function nodeAnchor(e: ClickLike, nodeId: string): Anchor {
  const wrapper = typeof document !== 'undefined' ? document.querySelector(`.react-flow__node[data-id="${escapeAttr(nodeId)}"]`) : null;
  if (wrapper) return wrapper;
  return e.currentTarget instanceof Element ? e.currentTarget : pointAnchor(e);
}
