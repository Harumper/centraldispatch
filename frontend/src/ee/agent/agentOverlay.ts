// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/** Lot UI-4c — the backend end of a selected domain's issuance path, PURE part (AgentCanvasOverlay.tsx draws it). */
import type { Edge, Node } from 'reactflow';
import type { ManagedCertificate } from '../../services/certManagerApi';
import { NODE_W } from '../../stores/canvasBuildNodes';
import { CERT_MANAGER_NODE_ID } from '../../stores/canvasCertManagerNode';
import type { OverlayNodeData } from '../../components/nodes/OverlayNode';
import type { Agent } from './agentApi';

const under = (name: string, domain: string) => { const n = name.replace(/^\*\./, '').toLowerCase(); const d = domain.toLowerCase(); return n === d || n.endsWith(`.${d}`); };

/** The overlay for one selected domain, or null when no backend agent serves its names. */
export function agentOverlay(domainNode: Node, certs: ManagedCertificate[], agents: Agent[], withCertManager: boolean, t: (k: string, o?: Record<string, unknown>) => string): { nodes: Node[]; edges: Edge[] } | null {
  const domain = (domainNode.data as { name?: string }).name ?? '';
  const rows = certs.filter((c) => c.owner.kind === 'AGENT' && c.owner.consumerId && c.names.some((n) => under(n, domain)));
  const byAgent = new Map<string, ManagedCertificate>();
  for (const r of rows) if (!byAgent.has(r.owner.consumerId!)) byAgent.set(r.owner.consumerId!, r);
  if (!byAgent.size) return null;
  const nodes: Node[] = []; const edges: Edge[] = [];
  [...byAgent.entries()].forEach(([consumerId, cert], i) => {
    const agent = agents.find((a) => a.id === consumerId);
    const central = cert.custody === 'CENTRAL';
    const id = `agent-overlay-${consumerId}`;
    const data: OverlayNodeData = {
      tone: 'agent', title: agent?.backend.name ?? cert.owner.name ?? consumerId, subtitle: t('canvas.agent', { name: agent?.name ?? cert.owner.name ?? '' }),
      badges: agent ? [{ text: t(`health.${agent.health}`), tone: agent.health === 'healthy' ? 'ok' : agent.health === 'degraded' ? 'warn' : 'bad' }] : [],
      lock: t(central ? 'canvas.lockCentral' : 'canvas.lockIsolated'),
    };
    nodes.push({ id, type: 'overlayNode', position: { x: domainNode.position.x + i * (NODE_W + 40), y: domainNode.position.y + 260 }, data, selectable: false, draggable: false, connectable: false });
    edges.push({ id: `${id}-served`, source: domainNode.id, target: id, sourceHandle: 'bottom', targetHandle: 'top', type: 'smoothstep', focusable: false, deletable: false, label: t('canvas.servedBy'), style: { stroke: '#10b981', strokeDasharray: '2 4', strokeWidth: 2 }, labelStyle: { fill: '#e5e7eb', fontSize: '0.7rem' }, labelBgStyle: { fill: '#111827' } });
    if (withCertManager) {
      const challenge = cert.challenge === 'HTTP01' ? 'HTTP-01' : 'DNS-01';
      edges.push({
        id: `${id}-issuance`, source: CERT_MANAGER_NODE_ID, target: id, sourceHandle: 'bottom', targetHandle: 'top', type: 'smoothstep', animated: true, focusable: false, deletable: false, zIndex: 10,
        label: t(central ? 'canvas.pathCentral' : 'canvas.pathIsolated', { challenge }),
        style: { stroke: central ? '#22d3ee' : '#c084fc', strokeWidth: 2.5, ...(central ? {} : { strokeDasharray: '6 4' }) }, labelStyle: { fill: '#e5e7eb', fontSize: '0.7rem' }, labelBgStyle: { fill: '#111827' },
      });
    }
  });
  return { nodes, edges };
}
