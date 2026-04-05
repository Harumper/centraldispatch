import type { Node, Edge } from 'reactflow';
import type { TraefikInstance, Domain, Service } from '../types/models';

const NODE_W = 240;
const NODE_H = 120;
const RANK_GAP = 180; // vertical gap between ranks
const MIN_RADIUS = 200; // minimum arc radius for children spread
const EDGE_STYLE = { strokeWidth: 2 };
const COLORS = { traefik: '#10b981', waf: '#f59e0b', domain: '#0ea5e9', service: '#f97316' };

type Pos = { x: number; y: number };
type BuildResult = { nodes: Node[]; edges: Edge[] };

/**
 * Place children in a 180° arc (semicircle) below a parent node.
 * Returns positions centered under parentPos.
 */
function arcLayout(parentPos: Pos, count: number, radius?: number): Pos[] {
  if (count === 0) return [];
  if (count === 1) return [{ x: parentPos.x, y: parentPos.y + RANK_GAP }];

  const r = radius || Math.max(MIN_RADIUS, count * 80);
  const positions: Pos[] = [];
  for (let i = 0; i < count; i++) {
    // Spread from π (left) to 0 (right) — 180° arc below parent
    const angle = Math.PI - (i / (count - 1)) * Math.PI;
    positions.push({
      x: parentPos.x + r * Math.cos(angle),
      y: parentPos.y + RANK_GAP + r * Math.sin(angle) * 0.5, // flatten the arc vertically
    });
  }
  return positions;
}

/** Snap position to 20px grid */
function snap(pos: Pos): Pos {
  return { x: Math.round(pos.x / 20) * 20, y: Math.round(pos.y / 20) * 20 };
}

function makeEdge(id: string, source: string, target: string, color: string, label?: string): Edge {
  const edge: Edge = {
    id, source, target,
    sourceHandle: 'bottom', targetHandle: 'top',
    type: 'smoothstep', animated: true,
    style: { stroke: color, ...EDGE_STYLE },
  };
  if (label !== undefined) {
    edge.label = label;
    edge.labelStyle = { fill: '#9ca3af', fontSize: 10 };
    edge.labelBgStyle = { fill: '#1f2937', fillOpacity: 0.8 };
  }
  return edge;
}

function getServicesForDomain(services: Service[], domainId: string): Service[] {
  const result: Service[] = [];
  services.forEach((s) => {
    if (s.routes?.some((r) => r.domainId === domainId) && !result.find((x) => x.id === s.id)) {
      result.push(s);
    }
  });
  return result;
}

/**
 * Build canvas nodes and edges with radial arc layout.
 */
export function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  _canvasState: unknown = null,
  viewMode: string = 'global'
): BuildResult {
  return viewMode === 'global'
    ? buildGlobalView(traefikInstances, domains, services)
    : buildDomainDetailView(traefikInstances, domains, services, viewMode);
}

// --- Global view ---

function buildGlobalView(
  instances: TraefikInstance[], domains: Domain[], services: Service[]
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const positions: Record<string, Pos> = {};

  const masters = instances.filter((t) => !t.parentId);
  const dispatchers = instances.filter((t) => t.parentId);

  // Masters spread horizontally at top
  const mastersSpread = masters.length > 1 ? (masters.length - 1) * 400 : 0;
  masters.forEach((m, i) => {
    const pos = snap({
      x: -mastersSpread / 2 + i * 400,
      y: 0,
    });
    positions[m.id] = pos;
    nodes.push({ id: `traefik-${m.id}`, type: 'traefikNode', position: pos, data: m });
  });

  // For each master, arc its dispatchers below it
  masters.forEach((master) => {
    const children = dispatchers.filter((d) => d.parentId === master.id);
    const parentPos = positions[master.id];
    const childPositions = arcLayout(parentPos, children.length);

    children.forEach((disp, i) => {
      const pos = snap(childPositions[i]);
      positions[disp.id] = pos;

      // WAF node between master and dispatcher
      if (disp.wafEnabled && disp.wafContainerName) {
        const wafPos = snap({ x: (parentPos.x + pos.x) / 2, y: (parentPos.y + pos.y) / 2 });
        nodes.push({
          id: `waf-${disp.id}`, type: 'wafNode', position: wafPos,
          data: { containerName: disp.wafContainerName, mode: disp.wafMode, level: disp.wafLevel, dispatcherName: disp.name, dispatcherId: disp.id },
        });
        edges.push(makeEdge(`edge-t-${master.id}-waf-${disp.id}`, `traefik-${master.id}`, `waf-${disp.id}`, COLORS.waf));
        edges.push(makeEdge(`edge-waf-${disp.id}-t-${disp.id}`, `waf-${disp.id}`, `traefik-${disp.id}`, COLORS.waf));
      } else {
        edges.push(makeEdge(`edge-t-${master.id}-${disp.id}`, `traefik-${master.id}`, `traefik-${disp.id}`, COLORS.traefik));
      }

      nodes.push({ id: `traefik-${disp.id}`, type: 'traefikNode', position: pos, data: disp });
    });
  });

  // Standalone dispatchers (no parent) — place at top alongside masters
  const standalone = dispatchers.filter((d) => !masters.find((m) => m.id === d.parentId));
  standalone.forEach((t, i) => {
    const pos = snap({ x: mastersSpread / 2 + 400 + i * 400, y: 0 });
    positions[t.id] = pos;
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position: pos, data: t });
  });

  // For each traefik (master or dispatcher), arc its domains below it
  instances.forEach((t) => {
    const tDomains = domains.filter((d) => d.traefikId === t.id);
    if (tDomains.length === 0) return;

    const parentPos = positions[t.id];
    if (!parentPos) return;

    const domainPositions = arcLayout(parentPos, tDomains.length);

    tDomains.forEach((domain, i) => {
      const pos = snap(domainPositions[i]);
      const linked = getServicesForDomain(services, domain.id);
      const onlineCount = linked.filter((s) => s.status === 'ONLINE').length;

      nodes.push({
        id: `domain-${domain.id}`, type: 'domainBlockNode', position: pos,
        data: {
          id: domain.id, name: domain.name, provider: domain.provider,
          certificateType: domain.certificateType, status: domain.status,
          serviceCount: linked.length, onlineCount, offlineCount: linked.length - onlineCount,
        },
      });

      edges.push(makeEdge(`edge-d-${domain.id}`, `traefik-${t.id}`, `domain-${domain.id}`, COLORS.domain));
    });
  });

  return { nodes, edges };
}

// --- Domain detail view ---

function buildDomainDetailView(
  instances: TraefikInstance[], domains: Domain[], services: Service[], domainId: string
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  const domain = domains.find((d) => d.id === domainId);
  if (!domain) return { nodes, edges };

  // Find traefik chain
  const dispatcher = instances.find((t) => t.id === domain.traefikId);
  const master = dispatcher?.parentId ? instances.find((t) => t.id === dispatcher.parentId) : null;

  // Layout: master at top, then dispatcher, then domain, then services arc
  let y = 0;

  if (master) {
    const masterPos = snap({ x: 0, y });
    nodes.push({ id: `traefik-${master.id}`, type: 'traefikNode', position: masterPos, data: master });
    y += RANK_GAP;

    if (dispatcher) {
      // WAF between master and dispatcher
      if (dispatcher.wafEnabled && dispatcher.wafContainerName) {
        const wafPos = snap({ x: 0, y });
        nodes.push({
          id: `waf-${dispatcher.id}`, type: 'wafNode', position: wafPos,
          data: { containerName: dispatcher.wafContainerName, mode: dispatcher.wafMode, level: dispatcher.wafLevel, dispatcherName: dispatcher.name, dispatcherId: dispatcher.id },
        });
        edges.push(makeEdge(`edge-t-${master.id}-waf-${dispatcher.id}`, `traefik-${master.id}`, `waf-${dispatcher.id}`, COLORS.waf));
        edges.push(makeEdge(`edge-waf-${dispatcher.id}-t-${dispatcher.id}`, `waf-${dispatcher.id}`, `traefik-${dispatcher.id}`, COLORS.waf));
        y += RANK_GAP;
      } else {
        edges.push(makeEdge(`edge-t-${master.id}-${dispatcher.id}`, `traefik-${master.id}`, `traefik-${dispatcher.id}`, COLORS.traefik));
      }
    }
  }

  if (dispatcher) {
    const dispPos = snap({ x: 0, y });
    nodes.push({ id: `traefik-${dispatcher.id}`, type: 'traefikNode', position: dispPos, data: dispatcher });
    y += RANK_GAP;
  }

  // Domain node
  const domainPos = snap({ x: 0, y });
  nodes.push({ id: `domain-${domain.id}`, type: 'domainNode', position: domainPos, data: domain });

  if (domain.traefikId) {
    edges.push(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, COLORS.domain));
  }

  // Services in arc below domain
  const linked = getServicesForDomain(services, domainId);
  const servicePositions = arcLayout(domainPos, linked.length);

  linked.forEach((service, i) => {
    const pos = snap(servicePositions[i]);
    nodes.push({ id: `service-${service.id}`, type: 'serviceNode', position: pos, data: service });

    const route = service.routes?.find((r) => r.domainId === domainId);
    const label = route ? (route.subdomain === '@' ? '/' : route.subdomain) : undefined;
    edges.push(makeEdge(`edge-s-${service.id}-d-${domainId}`, `domain-${domainId}`, `service-${service.id}`, COLORS.service, label));
  });

  return { nodes, edges };
}
