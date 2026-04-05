import dagre from 'dagre';
import type { Node, Edge } from 'reactflow';
import type { TraefikInstance, Domain, Service } from '../types/models';

const NODE_WIDTH = 240;
const NODE_HEIGHT = 120;
const EDGE_STYLE = { strokeWidth: 2 };
const COLORS = { traefik: '#10b981', waf: '#f59e0b', domain: '#0ea5e9', service: '#f97316' };

type BuildResult = { nodes: Node[]; edges: Edge[] };

/**
 * Apply dagre hierarchical layout (top → bottom) to nodes and edges.
 * Dagre calculates optimal positions, then we convert to ReactFlow coords.
 */
function applyDagreLayout(nodes: Node[], edges: Edge[]): void {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 60, ranksep: 100, marginx: 40, marginy: 40 });

  nodes.forEach((node) => {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });

  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  nodes.forEach((node) => {
    const pos = g.node(node.id);
    // Dagre returns center position, ReactFlow uses top-left
    node.position = { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 };
  });

  // Update edge handles based on new positions
  edges.forEach((edge) => {
    const src = nodes.find((n) => n.id === edge.source);
    const tgt = nodes.find((n) => n.id === edge.target);
    if (src && tgt) {
      // For TB layout, source is bottom, target is top
      edge.sourceHandle = 'bottom';
      edge.targetHandle = 'top';
    }
  });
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
 * Build canvas nodes and edges from API data.
 * Supports "global" view (domain blocks) and domain detail view (individual services).
 * Dagre handles all positioning automatically.
 */
export function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  _canvasState: unknown = null,
  viewMode: string = 'global'
): BuildResult {
  const result = viewMode === 'global'
    ? buildGlobalView(traefikInstances, domains, services)
    : buildDomainDetailView(traefikInstances, domains, services, viewMode);

  applyDagreLayout(result.nodes, result.edges);
  return result;
}

// --- Global view: Internet → Masters → Dispatchers → Domain blocks ---

function buildGlobalView(
  instances: TraefikInstance[], domains: Domain[], services: Service[]
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Traefik nodes
  instances.forEach((t) => {
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position: { x: 0, y: 0 }, data: t });
  });

  // WAF nodes + edges
  instances.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position: { x: 0, y: 0 },
      data: { containerName: t.wafContainerName, mode: t.wafMode, level: t.wafLevel, dispatcherName: t.name, dispatcherId: t.id },
    });
  });

  // Traefik hierarchy edges
  instances.forEach((t) => {
    if (!t.parentId) return;
    if (t.wafEnabled && t.wafContainerName) {
      edges.push(makeEdge(`edge-t-${t.parentId}-waf-${t.id}`, `traefik-${t.parentId}`, `waf-${t.id}`, COLORS.waf));
      edges.push(makeEdge(`edge-waf-${t.id}-t-${t.id}`, `waf-${t.id}`, `traefik-${t.id}`, COLORS.waf));
    } else {
      edges.push(makeEdge(`edge-t-${t.parentId}-${t.id}`, `traefik-${t.parentId}`, `traefik-${t.id}`, COLORS.traefik));
    }
  });

  // Domain blocks
  domains.forEach((domain) => {
    const linked = getServicesForDomain(services, domain.id);
    const onlineCount = linked.filter((s) => s.status === 'ONLINE').length;

    nodes.push({
      id: `domain-${domain.id}`, type: 'domainBlockNode', position: { x: 0, y: 0 },
      data: {
        id: domain.id, name: domain.name, provider: domain.provider,
        certificateType: domain.certificateType, status: domain.status,
        serviceCount: linked.length, onlineCount, offlineCount: linked.length - onlineCount,
      },
    });

    if (domain.traefikId) {
      edges.push(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, COLORS.domain));
    }
  });

  return { nodes, edges };
}

// --- Domain detail view: chain for a single domain with services ---

function buildDomainDetailView(
  instances: TraefikInstance[], domains: Domain[], services: Service[], domainId: string
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  const domain = domains.find((d) => d.id === domainId);
  if (!domain) return { nodes, edges };

  // Find relevant traefik chain
  const relevant: TraefikInstance[] = [];
  const dispatcher = instances.find((t) => t.id === domain.traefikId);
  if (dispatcher) {
    relevant.push(dispatcher);
    if (dispatcher.parentId) {
      const master = instances.find((t) => t.id === dispatcher.parentId);
      if (master) relevant.push(master);
    }
  }

  // Traefik nodes
  relevant.forEach((t) => {
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position: { x: 0, y: 0 }, data: t });
  });

  // WAF nodes
  relevant.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position: { x: 0, y: 0 },
      data: { containerName: t.wafContainerName, mode: t.wafMode, level: t.wafLevel, dispatcherName: t.name, dispatcherId: t.id },
    });
  });

  // Traefik edges
  relevant.forEach((t) => {
    if (!t.parentId) return;
    if (t.wafEnabled && t.wafContainerName) {
      edges.push(makeEdge(`edge-t-${t.parentId}-waf-${t.id}`, `traefik-${t.parentId}`, `waf-${t.id}`, COLORS.waf));
      edges.push(makeEdge(`edge-waf-${t.id}-t-${t.id}`, `waf-${t.id}`, `traefik-${t.id}`, COLORS.waf));
    } else {
      edges.push(makeEdge(`edge-t-${t.parentId}-${t.id}`, `traefik-${t.parentId}`, `traefik-${t.id}`, COLORS.traefik));
    }
  });

  // Domain node (full detail)
  nodes.push({
    id: `domain-${domain.id}`, type: 'domainNode', position: { x: 0, y: 0 }, data: domain,
  });

  if (domain.traefikId) {
    edges.push(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, COLORS.domain));
  }

  // Service nodes
  const linked = getServicesForDomain(services, domainId);
  linked.forEach((service) => {
    nodes.push({
      id: `service-${service.id}`, type: 'serviceNode', position: { x: 0, y: 0 }, data: service,
    });

    const route = service.routes?.find((r) => r.domainId === domainId);
    const label = route ? (route.subdomain === '@' ? '/' : route.subdomain) : undefined;
    edges.push(makeEdge(`edge-s-${service.id}-d-${domainId}`, `domain-${domainId}`, `service-${service.id}`, COLORS.service, label));
  });

  return { nodes, edges };
}
