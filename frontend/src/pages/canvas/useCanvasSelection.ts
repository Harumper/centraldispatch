/**
 * Canvas — what the popover shows (ONE of: container node, edge flow, domain node, service
 * node) and the element it is anchored to: the node's DOM wrapper (`.react-flow__node[data-id]`,
 * which moves with the canvas so the popover follows), or a virtual element at the click point
 * for an edge (an edge's box spans its whole path). `close` is shared by every dismissal path.
 */
import { useCallback, useState } from 'react';
import type { Node, Edge } from 'reactflow';
import type { ReferenceType, VirtualElement } from '@floating-ui/react';
import { statsSelectionFor, type StatsSelection } from './nodeStats';
import { flowSelectionFor, type EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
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
  | { kind: 'service'; sel: ServicePopoverData };
export type AnchoredSelection = PopoverSelection & { anchor: ReferenceType };

type NodeLike = { type?: string; data: Record<string, unknown> };
type ClickLike = { clientX: number; clientY: number; currentTarget?: unknown };

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Node → popover selection (null for internet / service group). Domain data comes from either node type. */
export function popoverSelectionFor(node: NodeLike): PopoverSelection | null {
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
  return null;
}

export function pointAnchor(e: ClickLike): VirtualElement {
  const { clientX: x, clientY: y } = e;
  const el = e.currentTarget instanceof Element ? e.currentTarget : undefined;
  return { getBoundingClientRect: () => ({ x, y, width: 0, height: 0, top: y, left: x, right: x, bottom: y }), contextElement: el };
}

const escapeAttr = (id: string) => (typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(id) : id.replace(/["\\]/g, '\\$&'));

export function nodeAnchor(e: ClickLike, nodeId: string): ReferenceType {
  const wrapper = typeof document !== 'undefined' ? document.querySelector(`.react-flow__node[data-id="${escapeAttr(nodeId)}"]`) : null;
  if (wrapper) return wrapper;
  return e.currentTarget instanceof Element ? e.currentTarget : pointAnchor(e);
}

export function useCanvasSelection() {
  const [selection, setSelection] = useState<AnchoredSelection | null>(null);
  const onNodeClick = useCallback((e: React.MouseEvent, node: Node) => {
    const sel = popoverSelectionFor(node as NodeLike);
    setSelection(sel ? { ...sel, anchor: nodeAnchor(e, node.id) } : null);
  }, []);
  const onEdgeClick = useCallback((e: React.MouseEvent, edge: Edge) => {
    const sel = flowSelectionFor(edge);
    setSelection(sel ? { kind: 'flow', sel, anchor: pointAnchor(e) } : null);
  }, []);
  const close = useCallback(() => setSelection(null), []);
  return { selection, onNodeClick, onEdgeClick, close };
}
