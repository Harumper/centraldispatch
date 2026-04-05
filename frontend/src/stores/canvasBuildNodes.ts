import type { Node, Edge } from 'reactflow';
import { getBestHandles, Position } from './canvasEdgeUtils';
import type { TraefikInstance, Domain, Service } from '../types/models';

const EDGE_STYLE = { strokeWidth: 2 };
const COLORS = { traefik: '#10b981', waf: '#f59e0b', domain: '#0ea5e9', service: '#f97316' };

type BuildResult = { nodes: Node[]; edges: Edge[] };

function makeEdge(
  id: string, source: string, target: string,
  srcPos: Position, tgtPos: Position, color: string,
  label?: string
): Edge {
  const { sourceHandle, targetHandle } = getBestHandles(srcPos, tgtPos);
  const edge: Edge = {
    id, source, target, sourceHandle, targetHandle,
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

function autoPos(posX: number, posY: number, autoX: number, autoY: number): Position {
  return (posX === 0 && posY === 0) ? { x: autoX, y: autoY } : { x: posX, y: posY };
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
 * Build canvas nodes and edges from API data.
 * Supports "global" view (overview with domain blocks) and domain detail view.
 */
export function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  canvasState: any = null,
  viewMode: string = 'global'
): BuildResult {
  if (viewMode === 'global') {
    return buildGlobalView(traefikInstances, domains, services);
  }
  return buildDomainDetailView(traefikInstances, domains, services, viewMode);
}

function buildGlobalView(
  traefikInstances: TraefikInstance[], domains: Domain[], services: Service[]
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const tPos: Record<string, Position> = {};
  const wPos: Record<string, Position> = {};

  addTraefikNodes(traefikInstances, tPos, nodes);
  addWafNodes(traefikInstances, tPos, wPos, nodes);
  buildTraefikEdges(traefikInstances, tPos, wPos, edges);

  domains.forEach((domain, index) => {
    const linked = getServicesForDomain(services, domain.id);
    const onlineCount = linked.filter((s) => s.status === 'ONLINE').length;
    const dPos = domain.traefikId ? tPos[domain.traefikId] : null;
    const position = autoPos(
      domain.positionX, domain.positionY,
      dPos ? dPos.x + 300 : 400,
      dPos ? dPos.y + index * 120 : 100 + index * 120
    );

    nodes.push({
      id: `domain-${domain.id}`, type: 'domainBlockNode', position,
      data: {
        id: domain.id, name: domain.name, provider: domain.provider,
        certificateType: domain.certificateType, status: domain.status,
        serviceCount: linked.length, onlineCount,
        offlineCount: linked.length - onlineCount,
      },
    });

    if (domain.traefikId && tPos[domain.traefikId]) {
      edges.push(makeEdge(
        `edge-domain-${domain.id}`, `traefik-${domain.traefikId}`,
        `domain-${domain.id}`, tPos[domain.traefikId], position, COLORS.domain
      ));
    }
  });

  return { nodes, edges };
}

function buildDomainDetailView(
  traefikInstances: TraefikInstance[], domains: Domain[],
  services: Service[], domainId: string
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const tPos: Record<string, Position> = {};
  const wPos: Record<string, Position> = {};

  const domain = domains.find((d) => d.id === domainId);
  if (!domain) return { nodes, edges };

  // Collect only relevant traefik instances (dispatcher + optional master)
  const relevant: TraefikInstance[] = [];
  const dispatcher = traefikInstances.find((t) => t.id === domain.traefikId);
  if (dispatcher) {
    relevant.push(dispatcher);
    if (dispatcher.parentId) {
      const master = traefikInstances.find((t) => t.id === dispatcher.parentId);
      if (master) relevant.push(master);
    }
  }

  addTraefikNodes(relevant, tPos, nodes);
  addWafNodes(relevant, tPos, wPos, nodes);
  buildTraefikEdges(relevant, tPos, wPos, edges);

  const dPos = domain.traefikId ? tPos[domain.traefikId] : null;
  const domainPosition = autoPos(
    domain.positionX, domain.positionY,
    dPos ? dPos.x + 300 : 400, dPos ? dPos.y : 100
  );

  nodes.push({
    id: `domain-${domain.id}`, type: 'domainNode',
    position: domainPosition, data: domain,
  });

  if (domain.traefikId && tPos[domain.traefikId]) {
    edges.push(makeEdge(
      `edge-domain-${domain.id}`, `traefik-${domain.traefikId}`,
      `domain-${domain.id}`, tPos[domain.traefikId], domainPosition, COLORS.domain
    ));
  }

  // Service nodes linked to this domain via routes
  const linked = getServicesForDomain(services, domainId);
  linked.forEach((service, index) => {
    const sPos = autoPos(
      service.positionX, service.positionY,
      domainPosition.x + 300, domainPosition.y + index * 100
    );
    nodes.push({
      id: `service-${service.id}`, type: 'serviceNode',
      position: sPos, data: service,
    });

    const route = service.routes?.find((r) => r.domainId === domainId);
    const label = route ? (route.subdomain === '@' ? '/' : route.subdomain) : undefined;
    edges.push(makeEdge(
      `edge-service-${service.id}-domain-${domainId}`,
      `domain-${domainId}`, `service-${service.id}`,
      domainPosition, sPos, COLORS.service, label
    ));
  });

  return { nodes, edges };
}

// --- Shared helpers ---

function addTraefikNodes(
  instances: TraefikInstance[], positions: Record<string, Position>, nodes: Node[]
): void {
  instances.forEach((t) => {
    const position = { x: t.positionX || 100, y: t.positionY || 100 };
    positions[t.id] = position;
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position, data: t });
  });
}

function addWafNodes(
  instances: TraefikInstance[], tPos: Record<string, Position>,
  wPos: Record<string, Position>, nodes: Node[]
): void {
  instances.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    const pPos = tPos[t.parentId];
    const dPos = tPos[t.id];
    if (!pPos || !dPos) return;

    const position = { x: (pPos.x + dPos.x) / 2, y: (pPos.y + dPos.y) / 2 };
    wPos[t.id] = position;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position,
      data: {
        containerName: t.wafContainerName, mode: t.wafMode, level: t.wafLevel,
        dispatcherName: t.name, dispatcherId: t.id,
      },
    });
  });
}

function buildTraefikEdges(
  instances: TraefikInstance[], tPos: Record<string, Position>,
  wPos: Record<string, Position>, edges: Edge[]
): void {
  instances.forEach((t) => {
    if (!t.parentId || !tPos[t.parentId]) return;
    const srcPos = tPos[t.parentId];
    const tgtPos = tPos[t.id];

    if (t.wafEnabled && t.wafContainerName && wPos[t.id]) {
      const wp = wPos[t.id];
      edges.push(makeEdge(
        `edge-traefik-${t.parentId}-waf-${t.id}`,
        `traefik-${t.parentId}`, `waf-${t.id}`, srcPos, wp, COLORS.waf
      ));
      edges.push(makeEdge(
        `edge-waf-${t.id}-traefik-${t.id}`,
        `waf-${t.id}`, `traefik-${t.id}`, wp, tgtPos, COLORS.waf
      ));
    } else {
      edges.push(makeEdge(
        `edge-traefik-${t.parentId}-${t.id}`,
        `traefik-${t.parentId}`, `traefik-${t.id}`, srcPos, tgtPos, COLORS.traefik
      ));
    }
  });
}
