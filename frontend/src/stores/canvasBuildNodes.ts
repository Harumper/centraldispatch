// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Node, Edge } from 'reactflow';
import type { TraefikInstance, Domain, Service } from '../types/models';
import { instanceEdgeState, domainEdgeState, serviceEdgeState, serviceGroupEdgeState, edgeAppearance, type EdgeState } from './canvasEdgeState';
import { withFlow, internetFlow, dispatcherFlow, domainFlow, serviceFlow } from './canvasEdgeFlow';
import { certCluster, type CertManagerNodeData } from './canvasCertManagerNode';
import { layoutMetrics, rowHeightsFrom, DEFAULT_ROW_HEIGHTS, type LayoutMetrics } from './layoutMetrics';

export const NODE_W = 240;
/** Lot 2: the gap between a node and its satellite (cd-certs → its CA). */
const SATELLITE_GAP = 80;

// Row Y positions are no longer hard-coded: layoutMetrics derives them from the row heights
// (tallest node per layer — defaults for now, measured in Lot 2) and named gaps. Index matches
// nodeLayer(): 0=internet, 1=master, 2=waf, 3=dispatcher, 4=domain, 5=service.

/**
 * Horizontal gap between sibling subtrees, depending on the PARENT's layer.
 * The idea: siblings under the same master are different dispatchers, we
 * want a big gap between them; siblings under the same dispatcher are
 * related domains, we want them tight.
 */
function hGapUnder(parentLayer: number): number {
  if (parentLayer === 1) return 200; // dispatchers under a master — big
  if (parentLayer === 0) return 160; // masters under internet — medium
  return 40;                          // default (domains/services) — tight
}
const EDGE_STYLE = { strokeWidth: 2 };

type BuildResult = { nodes: Node[]; edges: Edge[] };

/**
 * Assign a fixed layer index to a node based on its type so all siblings
 * of the same kind end up on the same horizontal line, even when some
 * branches go through an extra WAF node and others don't.
 */
export function nodeLayer(node: { type?: string; data?: unknown }): number {
  const type = node.type || '';
  if (type === 'internetNode' || type === 'certManagerNode' || type === 'caNode') return 0; // UI-3b: cd-certs beside Internet; lot 2: its CA beside it
  if (type === 'traefikNode' || type === 'silhouetteNode') {
    // master = no parent, dispatcher = has parentId
    const data = node.data as { parentId?: string | null } | undefined;
    return data?.parentId ? 3 : 1;
  }
  if (type === 'wafNode') return 2;
  if (type === 'domainNode' || type === 'domainBlockNode') return 4;
  if (type === 'serviceNode' || type === 'serviceGroupNode') return 5;
  return 2;
}

/**
 * Bottom-up centered tree layout.
 *
 * 1. Place each leaf (domain / service) and give it a subtree width of NODE_W.
 * 2. For each internal node, its subtree width = sum of children widths + gaps.
 * 3. Recursively place: a parent is centered horizontally over the block
 *    formed by its children.
 * 4. Y coordinates come from the row of the node's layer (see `nodeLayer` and
 *    `metrics.rowY`), so dispatchers with vs. without WAF line up on the same row
 *    whatever the real card heights. Bus edges receive the computed bus height.
 */
export function applyCenteredLayout(nodes: Node[], edges: Edge[], metrics: LayoutMetrics = layoutMetrics()): void {
  if (nodes.length === 0) return;

  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();

  // Lot 2: a « satellite » (data.satelliteOf) is placed beside its anchor AFTER the tree — never a root, a child or a width;
  const satelliteOf = (n: Node | undefined) => (n?.data as { satelliteOf?: string } | undefined)?.satelliteOf;
  const isSatellite = (id: string) => nodeById.has(satelliteOf(nodeById.get(id)) ?? ''); // anchor not shown → a root
  const notTree = (e: Edge) => isSatellite(e.target) || isSatellite(e.source) || (e.data as { layout?: string } | undefined)?.layout === 'none'; // cert cluster links
  for (const e of edges) {
    if (notTree(e)) continue;
    if (!children.has(e.source)) children.set(e.source, []);
    children.get(e.source)!.push(e.target);
    hasParent.add(e.target);
  }

  const roots = nodes.filter((n) => !hasParent.has(n.id) && !isSatellite(n.id));

  // Subtree width (bottom-up) — the gap between siblings is chosen based on
  // the parent's layer, so dispatchers under the same master are spaced out
  // more than domains under the same dispatcher.
  const widthOf = new Map<string, number>();
  const computeWidth = (id: string): number => {
    if (widthOf.has(id)) return widthOf.get(id)!;
    const kids = children.get(id) || [];
    if (kids.length === 0) {
      widthOf.set(id, NODE_W);
      return NODE_W;
    }
    const parentLayer = nodeLayer(nodeById.get(id)!);
    const gap = hGapUnder(parentLayer);
    let total = 0;
    for (const kid of kids) total += computeWidth(kid);
    total += gap * Math.max(0, kids.length - 1);
    const w = Math.max(NODE_W, total);
    widthOf.set(id, w);
    return w;
  };

  // Place each node, centered over its children block
  const placeNode = (id: string, leftX: number): void => {
    const w = widthOf.get(id)!;
    const centerX = leftX + w / 2;
    const node = nodeById.get(id);
    if (node) {
      node.position = {
        x: centerX - NODE_W / 2,
        y: metrics.rowY[nodeLayer(node)] ?? 0,
      };
    }
    const kids = children.get(id) || [];
    if (kids.length === 0) return;
    const parentLayer = nodeLayer(node!);
    const gap = hGapUnder(parentLayer);
    const kidsTotal =
      kids.reduce((s, k) => s + widthOf.get(k)!, 0) +
      gap * Math.max(0, kids.length - 1);
    let cursor = centerX - kidsTotal / 2;
    for (const kid of kids) {
      placeNode(kid, cursor);
      cursor += widthOf.get(kid)! + gap;
    }
  };

  // Compute widths starting from each root
  for (const root of roots) computeWidth(root.id);

  // Place each root side by side (rare: more than one disconnected root)
  let cursor = 0;
  for (const root of roots) {
    placeNode(root.id, cursor);
    cursor += widthOf.get(root.id)! + 200;
  }

  // Any orphan node that didn't get placed (shouldn't happen, but safety)
  let orphanY = 0;
  for (const n of nodes) {
    if (!n.position || (n.position.x === 0 && n.position.y === 0 && !roots.some((r) => r.id === n.id))) {
      // leave unchanged if it was placed
    }
    if (n.position === undefined) {
      n.position = { x: 0, y: orphanY };
      orphanY += (metrics.rowHeights[nodeLayer(n)] ?? 0) + 20;
    }
  }

  for (const n of nodes) {
    const anchor = nodeById.get(satelliteOf(n) ?? '');
    if (anchor?.position) n.position = { x: anchor.position.x + ((n.data as { satelliteSide?: string }).satelliteSide === 'left' ? -1 : 1) * (NODE_W + SATELLITE_GAP), y: anchor.position.y };
  }

  // Align edge handles top/bottom for a clean vertical flow; bus edges learn where the bus is.
  for (const edge of edges) {
    if (notTree(edge)) continue; // the cert cluster's links keep their own handles (beside, not below)
    edge.sourceHandle = 'bottom';
    edge.targetHandle = 'top';
    if (edge.type === 'masterBusEdge') edge.data = { ...(edge.data ?? {}), busCenterY: metrics.busCenterY };
  }
}

type CanvasEdgeType = 'smoothstep' | 'masterBusEdge';

/**
 * Delegation D4: a client's parent Master is a SILHOUETTE ({ id, role } only) — its own node
 * type, no data, no panel. Internet becomes a silhouette too when every Master above it is one
 * (the client case): visible for the structure, no popover. The Internet → Master hop carries
 * no metrics then (the entry point aggregates every client — never isolable).
 */
function instanceNode(t: TraefikInstance): Node {
  return { id: `traefik-${t.id}`, type: t.silhouette ? 'silhouetteNode' : 'traefikNode', position: { x: 0, y: 0 }, data: t };
}
function internetNode(masters: TraefikInstance[]): Node {
  const silhouette = masters.length > 0 && masters.every((m) => m.silhouette);
  return { id: 'internet-main', type: 'internetNode', position: { x: 0, y: 0 }, data: { name: 'Internet', status: 'ONLINE', ...(silhouette ? { silhouette: true } : {}) } };
}

// Lot 2 / option B: the edge's ONLY colour is its downstream state — healthy animated,
// dead grey and still, unknown still (see canvasEdgeState.ts). No colour per family.
function makeEdge(id: string, source: string, target: string, label?: string, type: CanvasEdgeType = 'smoothstep', state: EdgeState = 'healthy'): Edge {
  const { stroke, animated } = edgeAppearance(state);
  const edge: Edge = {
    id, source, target,
    sourceHandle: 'bottom', targetHandle: 'top',
    type, animated,
    style: { stroke, ...EDGE_STYLE },
    data: { state },
  };
  if (label !== undefined) {
    edge.label = label;
    edge.labelStyle = { fill: 'var(--color-content-secondary)', fontSize: 10 }; // theme L1: dark = #9ca3af, unchanged
    edge.labelBgStyle = { fill: 'var(--color-surface-secondary)', fillOpacity: 0.8 }; // dark = #1f2937
  }
  return edge;
}

/**
 * Master → dispatcher wiring, WAF branch included — ONE implementation for both
 * views (C3): the global view and the per-domain view used to carry a copy each,
 * so the WAF placement/edges could drift apart. For every dispatcher of `instances`:
 *  - WAF deployed (wafEnabled + container): a `wafNode` above the dispatcher, the
 *    master → WAF hop on the bus (amber), the WAF → dispatcher hop (amber);
 *  - otherwise: the direct master → dispatcher bus edge (green). (Brique 4: the WAF
 *    is per domain — drawing the direct path of the non-WAF domains is a follow-up.)
 * Placement itself is left to applyCenteredLayout (WAF = layer 2, centered over
 * its dispatcher since it is its only child).
 */
function addMasterOutputs(instances: TraefikInstance[], nodes: Node[], edges: Edge[]): void {
  instances.forEach((t) => {
    if (!t.wafEnabled || !t.wafContainerName || !t.parentId) return;
    nodes.push({
      id: `waf-${t.id}`, type: 'wafNode', position: { x: 0, y: 0 },
      data: { containerName: t.wafContainerName, dispatcherName: t.name, dispatcherId: t.id }, // brique 4: mode/level per domain
    });
  });

  instances.forEach((t) => {
    if (!t.parentId) return;
    if (t.wafEnabled && t.wafContainerName) {
      // Master → WAF rides the same bus as direct dispatcher links: with only the
      // corridor to descend, a plain smoothstep ran its horizontal segment across
      // the whole width, on top of the bus (the orange line that "crossed").
      // Both WAF hops take the protected dispatcher's state (the WAF runtime is not known here).
      edges.push(withFlow(makeEdge(`edge-t-${t.parentId}-waf-${t.id}`, `traefik-${t.parentId}`, `waf-${t.id}`, undefined, 'masterBusEdge', instanceEdgeState(t)), dispatcherFlow(t)));
      edges.push(withFlow(makeEdge(`edge-waf-${t.id}-t-${t.id}`, `waf-${t.id}`, `traefik-${t.id}`, undefined, 'smoothstep', instanceEdgeState(t)), dispatcherFlow(t)));
    } else {
      // Direct master → dispatcher: bus edge routed above the WAF row (see MasterBusEdge).
      edges.push(withFlow(makeEdge(`edge-t-${t.parentId}-${t.id}`, `traefik-${t.parentId}`, `traefik-${t.id}`, undefined, 'masterBusEdge', instanceEdgeState(t)), dispatcherFlow(t)));
    }
  });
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
 * Build canvas nodes and edges with the home-grown centered tree layout
 * (applyCenteredLayout). Async signature kept for the call sites that await it.
 */
export async function buildCanvasFromApi(
  traefikInstances: TraefikInstance[],
  domains: Domain[],
  services: Service[] = [],
  _canvasState: unknown = null,
  viewMode: string = 'global',
  showInternet: boolean = true,
  rowHeights?: readonly number[],
  certManager: CertManagerNodeData | null = null,
): Promise<BuildResult> {
  const result = viewMode === 'global'
    ? buildGlobalView(traefikInstances, domains, services, showInternet)
    : buildDomainDetailView(traefikInstances, domains, services, viewMode, showInternet);
  if (certManager) { const c = certCluster(result.nodes, domains, certManager, viewMode === 'global' ? null : viewMode); result.nodes.push(...c.nodes); result.edges.push(...c.edges); } // + « provides » (T3: domain view → its terminating node only)

  // Lot 1: heights injected (defaults, or measured ones from the caller in Lot 2); row = tallest node of the layer.
  applyCenteredLayout(result.nodes, result.edges, layoutMetrics(rowHeights ?? rowHeightsFrom(result.nodes, nodeLayer, DEFAULT_ROW_HEIGHTS)));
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
    const masters = instances.filter((t) => !t.parentId);
    nodes.push(internetNode(masters));
    masters.forEach((m) => {
      edges.push(withFlow(makeEdge(`edge-internet-${m.id}`, 'internet-main', `traefik-${m.id}`, undefined, 'smoothstep', instanceEdgeState(m)), m.silhouette ? null : internetFlow(m)));
    });
  }

  instances.forEach((t) => {
    nodes.push(instanceNode(t));
  });

  addMasterOutputs(instances, nodes, edges);

  domains.forEach((domain) => {
    const linked = getServicesForDomain(services, domain.id);
    const onlineCount = linked.filter((s) => s.status === 'ONLINE').length;
    const owner = instances.find((t) => t.id === domain.traefikId);

    nodes.push({
      id: `domain-${domain.id}`, type: 'domainBlockNode', position: { x: 0, y: 0 },
      data: {
        id: domain.id, name: domain.name, localZone: !!domain.localZone, traefikId: domain.traefikId ?? null,
        certificateType: domain.certificateType, certMode: domain.certMode,
        // Lot 1 canvas: state the API already sends — S4 local check, route count (0 = inert domain)
        localCheckStatus: domain.localCheckStatus ?? null, localCheckedAt: domain.localCheckedAt ?? null,
        certCheckStatus: domain.certCheckStatus ?? null, certNotAfter: domain.certNotAfter ?? null, certError: domain.certError ?? null,
        // UI-3a cert layer: where TLS ends (wish / now) and who holds the key — read by the layer, never probed
        tlsTermination: domain.tlsTermination ?? null, tlsTerminationActive: domain.tlsTerminationActive ?? null, dispatcherCustody: domain.dispatcherCustody ?? null, wafEnabled: !!domain.wafEnabled, // brique 4
        routeCount: domain._count?.routes ?? domain.routes?.length ?? 0,
        serviceCount: linked.length, onlineCount, offlineCount: linked.length - onlineCount,
        // Domain popover: the Traefik series of this domain (same descriptor as its edge).
        flow: domainFlow(domain, owner, services),
      },
    });

    if (domain.traefikId) {
      edges.push(withFlow(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, undefined, 'smoothstep', domainEdgeState(domain, owner)), domainFlow(domain, owner, services)));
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
    nodes.push(internetNode([topTraefik]));
    edges.push(withFlow(makeEdge('edge-internet-top', 'internet-main', `traefik-${topTraefik.id}`, undefined, 'smoothstep', instanceEdgeState(topTraefik)), topTraefik.silhouette ? null : internetFlow(topTraefik)));
  }

  relevant.forEach((t) => {
    nodes.push(instanceNode(t));
  });

  addMasterOutputs(domain.wafEnabled ? relevant : relevant.map((t) => ({ ...t, wafContainerName: null })), nodes, edges); // brique 4: a domain without WAF goes direct

  nodes.push({
    id: `domain-${domain.id}`, type: 'domainNode', position: { x: 0, y: 0 }, data: { ...domain, flow: domainFlow(domain, dispatcher, services) },
  });

  if (domain.traefikId) {
    edges.push(withFlow(makeEdge(`edge-d-${domain.id}`, `traefik-${domain.traefikId}`, `domain-${domain.id}`, undefined, 'smoothstep', domainEdgeState(domain, dispatcher)), domainFlow(domain, dispatcher, services)));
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
    edges.push(makeEdge(`edge-svc-group-${domainId}`, `domain-${domainId}`, groupId,
      `${linked.length} services`, 'smoothstep', serviceGroupEdgeState(linked)));
  } else {
    linked.forEach((service) => {
      nodes.push({
        id: `service-${service.id}`, type: 'serviceNode', position: { x: 0, y: 0 }, data: { ...service, flow: serviceFlow(service, domainId, dispatcher) },
      });
      const route = service.routes?.find((r) => r.domainId === domainId);
      const label = route ? (route.subdomain === '@' ? '/' : route.subdomain) : undefined;
      edges.push(withFlow(makeEdge(`edge-s-${service.id}-d-${domainId}`, `domain-${domainId}`, `service-${service.id}`, label, 'smoothstep', serviceEdgeState(service)), serviceFlow(service, domainId, dispatcher)));
    });
  }

  return { nodes, edges };
}
