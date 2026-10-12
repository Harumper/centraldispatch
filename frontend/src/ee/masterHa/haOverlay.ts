// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the HA overlay of a selected Master, PURE part (HaCanvasOverlay.tsx draws it). */
import type { Edge, Node } from 'reactflow';
import { NODE_W } from '../../stores/canvasBuildNodes';
import type { OverlayNodeData } from '../../components/nodes/OverlayNode';
import { replicaUp, type HaStatus } from './haApi';

const STEP = NODE_W + 80;

/** The overlay for one selected Master, or null when HA is off / the Master is unknown. */
export function haOverlay(master: Node, status: HaStatus | undefined, t: (k: string, o?: Record<string, unknown>) => string): { nodes: Node[]; edges: Edge[] } | null {
  const id = (master.data as { id?: string }).id;
  const m = status?.active ? status.masters.find((x) => x.id === id) : undefined;
  if (!m) return null;
  const at = (dx: number): Node['position'] => ({ x: master.position.x + dx, y: master.position.y });
  const node = (nid: string, dx: number, data: OverlayNodeData): Node => ({ id: nid, type: 'overlayNode', position: at(dx), data, selectable: false, draggable: false, connectable: false });
  const edgeNode = node(`ha-edge-${m.id}`, -STEP, {
    tone: 'edge', title: t('canvas.edge'), subtitle: m.edge.name,
    badges: [{ text: m.edge.state, tone: m.edge.state === 'running' ? 'ok' : 'bad' }, ...(m.edge.drift ? [{ text: t('canvas.drift'), tone: 'warn' as const }] : [])],
  });
  const others = m.replicas.slice(1);
  const replicas = others.map((r, i) => node(`ha-replica-${r.name}`, STEP * (i + 1), { tone: 'replica', title: r.server, subtitle: r.name, badges: [{ text: r.edge[0] ?? r.state, tone: replicaUp(r) ? 'ok' : 'bad' }] }));
  const standby = m.standby.map((h, i) => node(`ha-standby-${h.id}`, STEP * (others.length + i + 1), { tone: 'standby', title: h.name, subtitle: t('canvas.standby'), badges: [{ text: t(h.revoked ? 'standby.revoked' : h.online ? 'standby.online' : 'standby.offline'), tone: h.online && !h.revoked ? 'ok' : 'warn' }] }));
  const link = (eid: string, source: string, target: string, label: string, dashed: boolean): Edge => ({
    id: eid, source, target, sourceHandle: 'right', targetHandle: 'left', type: 'smoothstep', label, focusable: false, deletable: false, zIndex: 10,
    style: { stroke: dashed ? '#a78bfa' : '#f59e0b', strokeWidth: 2, ...(dashed ? { strokeDasharray: '4 4' } : {}) }, labelStyle: { fill: '#e5e7eb', fontSize: '0.7rem' }, labelBgStyle: { fill: '#111827' },
  });
  const edges = [
    link(`ha-e-${m.id}-r1`, edgeNode.id, master.id, m.replicas[0]?.edge[0] ?? '', false),
    ...replicas.map((r, i) => ({ ...link(`ha-e-${r.id}`, edgeNode.id, r.id, others[i].edge[0] ?? '', false), sourceHandle: 'bottom', targetHandle: 'top' })),
    ...standby.map((s) => link(`ha-s-${s.id}`, master.id, s.id, t('canvas.mirror'), true)),
  ];
  return { nodes: [edgeNode, ...replicas, ...standby], edges };
}
