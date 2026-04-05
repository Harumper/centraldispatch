import ELK from 'elkjs/lib/elk.bundled.js';
import type { Node, Edge } from 'reactflow';
import type { TraefikInstance, Domain, Service } from '../types/models';

const elk = new ELK();

const NODE_W = 240;
const NODE_H = 120;
const EDGE_STYLE = { strokeWidth: 2 };
const COLORS = { traefik: '#10b981', waf: '#f59e0b', domain: '#0ea5e9', service: '#f97316' };

type BuildResult = { nodes: Node[]; edges: Edge[] };

/** ELK layout options for layered top-to-bottom hierarchy */
const ELK_OPTIONS = {
  'elk.algorithm': 'layered',
  'elk.direction': 'DOWN',
  'elk.layered.spacing.nodeNodeBetweenLayers': '160',
  'elk.spacing.nodeNode': '80',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.edgeRouting': 'SPLINES',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.alignment': 'CENTER',
  'elk.layered.compaction.postCompaction.strategy': 'EDGE_LENGTH',
};

/**
 * Apply ELK hierarchical layout to all nodes.
 */
async function applyElkLayout(nodes: Node[], edges: Edge[]): Promise<void> {
  if (nodes.length === 0) return;

  const elkGraph = {
    id: 'root',
    layoutOptions: ELK_OPTIONS,
    children: nodes.map((n) => ({ id: n.id, width: NODE_W, height: NODE_H })),
    edges: edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
  };

  const layout = await elk.layout(elkGraph);
  if (layout.children) {
    layout.children.forEach((elkNode) => {
      const node = nodes.find((n) => n.id === elkNode.id);
      if (node && elkNode.x !== undefined && elkNode.y !== undefined) {
        node.position = { x: elkNode.x, y: elkNode.y };
      }
    });
  }

  edges.forEach((edge) => {
    edge.sourceHandle = 'bottom';
    edge.targetHandle = 'top';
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
 * Build canvas nodes and edges with ELK.js auto-layout.
 * Returns a Promise — ELK layout is async.
 */
export async function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  _canvasState: unknown = null,
  viewMode: string = 'global',
  showInternet: boolean = true
): Promise<BuildResult> {
  const result = viewMode === 'global'
    ? buildGlobalView(traefikInstances, domains, services, showInternet)
    : buildDomainDetailView(traefikInstances, domains, services, viewMode, showInternet);

  await applyElkLayout(result.nodes, result.edges);
  return result;
}

// --- Global view ---

function buildGlobalView(
  instances: TraefikInstance[], domains: Domain[], services: Service[], showInternet: boolean
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Internet node at the top — connected to all masters
  if (showInternet) {
    nodes.push({
      id: 'internet-main', type: 'internetNode', position: { x: 0, y: 0 },
      data: { name: 'Internet', status: 'ONLINE' },
    });
    const masters = instances.filter((t) => !t.parentId);
    masters.forEach((m) => {
      edges.push(makeEdge(`edge-internet-${m.id}`, 'internet-main', `traefik-${m.id}`, '#22c55e'));
    });
  }

  instances.forEach((t) => {
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position: { x: 0, y: 0 }, data: t });
  });

  instances.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position: { x: 0, y: 0 },
      data: { containerName: t.wafContainerName, mode: t.wafMode, level: t.wafLevel, dispatcherName: t.name, dispatcherId: t.id },
    });
  });

  instances.forEach((t) => {
    if (!t.parentId) return;
    if (t.wafEnabled && t.wafContainerName) {
      edges.push(makeEdge(`edge-t-${t.parentId}-waf-${t.id}`, `traefik-${t.parentId}`, `waf-${t.id}`, COLORS.waf));
      edges.push(makeEdge(`edge-waf-${t.id}-t-${t.id}`, `waf-${t.id}`, `traefik-${t.id}`, COLORS.waf));
    } else {
      edges.push(makeEdge(`edge-t-${t.parentId}-${t.id}`, `traefik-${t.parentId}`, `traefik-${t.id}`, COLORS.traefik));
    }
  });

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

// --- Domain detail view ---

function buildDomainDetailView(
  instances: TraefikInstance[], domains: Domain[], services: Service[], domainId: string, showInternet: boolean
): BuildResult {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  const domain = domains.find((d) => d.id === domainId);
  if (!domain) return { nodes, edges };

  const relevant: TraefikInstance[] = [];
  const dispatcher = instances.find((t) => t.id === domain.traefikId);
  if (dispatcher) {
    relevant.push(dispatcher);
    if (dispatcher.parentId) {
      const master = instances.find((t) => t.id === dispatcher.parentId);
      if (master) relevant.push(master);
    }
  }

  // Internet node connected to the top of the chain
  if (showInternet && relevant.length > 0) {
    const topTraefik = relevant.find((t) => !t.parentId) || relevant[0];
    nodes.push({
      id: 'internet-main', type: 'internetNode', position: { x: 0, y: 0 },
      data: { name: 'Internet', status: 'ONLINE' },
    });
    edges.push(makeEdge('edge-internet-top', 'internet-main', `traefik-${topTraefik.id}`, '#22c55e'));
  }

  relevant.forEach((t) => {
    nodes.push({ id: `traefik-${t.id}`, type: 'traefikNode', position: { x: 0, y: 0 }, data: t });
  });

  relevant.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position: { x: 0, y: 0 },
      data: { containerName: t.wafContainerName, mode: t.wafMode, level: t.wafLevel, dispatcherName: t.name, dispatcherId: t.id },
    });
  });

  relevant.forEach((t) => {
    if (!t.parentId) return;
    if (t.wafEnabled && t.wafContainerName) {
      edges.push(makeEdge(`edge-t-${t.parentId}-waf-${t.id}`, `traefik-${t.parentId}`, `waf-${t.id}`, COLORS.waf));
      edges.push(makeEdge(`edge-waf-${t.id}-t-${t.id}`, `waf-${t.id}`, `traefik-${t.id}`, COLORS.waf));
    } else {
      edges.push(makeEdge(`edge-t-${t.parentId}-${t.id}`, `traefik-${t.parentId}`, `traefik-${t.id}`, COLORS.traefik));
    }
  });

  nodes.push({
    id: `domain-${domain.id}`, type: 'domainNode', position: { x: 0, y: 0 }, data: domain,
  });

  if (domain.traefikId) {
    edges.push(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, COLORS.domain));
  }

  // Services: individual nodes if ≤4, grouped node if ≥5
  const linked = getServicesForDomain(services, domainId);
  const GROUP_THRESHOLD = 5;

  if (linked.length >= GROUP_THRESHOLD) {
    const groupId = `service-group-${domainId}`;
    nodes.push({
      id: groupId, type: 'serviceGroupNode', position: { x: 0, y: 0 },
      data: {
        name: `${domain.name} Services`,
        services: linked.map((s) => ({
          id: s.id, name: s.name, status: s.status,
          host: s.host, port: s.port,
          backends: s.backends, routes: s.routes,
        })),
      },
    });
    edges.push(makeEdge(`edge-svc-group-${domainId}`, `domain-${domainId}`, groupId, COLORS.service,
      `${linked.length} services`));
  } else {
    linked.forEach((service) => {
      nodes.push({
        id: `service-${service.id}`, type: 'serviceNode', position: { x: 0, y: 0 }, data: service,
      });
      const route = service.routes?.find((r) => r.domainId === domainId);
      const label = route ? (route.subdomain === '@' ? '/' : route.subdomain) : undefined;
      edges.push(makeEdge(`edge-s-${service.id}-d-${domainId}`, `domain-${domainId}`, `service-${service.id}`, COLORS.service, label));
    });
  }

  return { nodes, edges };
}
