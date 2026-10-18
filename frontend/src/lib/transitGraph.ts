// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Vue transit en graphe — the domain's paths (transitPath, unchanged: it holds every rule) folded into ONE tree, PURE:
 * columns Internet | Master | (WAF) | Dispatcher | Backends, identical nodes merged (the shared prefix drawn once, then
 * a fan-out to the backends), ONE edge per hop and state — the same hop in two states (the TCP passthrough branch next
 * to the HTTP one) gives two parallel edges, each in its own lane. The edge carries the state, its notes, the axis B
 * gap ring and the services that take it. Paths with nothing to draw are listed apart.
 */
import { axisBGaps, type NodeKind, type SegmentNote, type SegmentState, type TransitNode, type TransitPath, type TransitResult } from './transitPath';

export interface GraphNode { id: string; node: TransitNode; column: number; row: number; /** centred row position (fractions allowed) */ y: number }
export interface GraphEdge {
  id: string; source: string; target: string; state: SegmentState; notes: SegmentNote[];
  /** An axis B hole on some path through it (ringed). */
  gap: boolean;
  /** Parallel edges between the same two nodes (two states): this one's lane, out of `lanes`. */
  lane: number; lanes: number;
  services: string[];
}
export interface TransitGraph {
  nodes: GraphNode[]; edges: GraphEdge[]; columns: number; rows: number;
  /** Paths drawn only partly (no backend) or not at all (UDP, TCP not exposed…): said under the graph. */
  listed: TransitPath[];
  /** Services whose stream goes past their Dispatcher's WAF (passthrough). */
  wafBypassed: string[];
}

/** A parallel edge's offset in px (React Flow's space), around the straight line between the two hops. */
export function laneOffset(lane: number, lanes: number, step = 26): number { return (lane - (lanes - 1) / 2) * step; }

const COLUMN: Record<NodeKind, number> = { internet: 0, master: 1, waf: 2, dispatcher: 3, backend: 4 };
export const nodeKey = (n: TransitNode) => (n.kind === 'internet' ? 'internet' : `${n.kind}:${n.id ?? ''}:${n.name}`);

export function transitGraph(result: TransitResult): TransitGraph {
  const nodes = new Map<string, TransitNode>();
  const edges = new Map<string, GraphEdge>();
  const listed: TransitPath[] = [];
  const bypassed = new Set<string>();
  for (const p of result.paths) {
    if (p.unsupported) listed.push(p);
    if (p.wafBypassed) bypassed.add(p.serviceName);
    const gaps = new Set(axisBGaps(p));
    p.nodes.forEach((n, i) => {
      const key = nodeKey(n);
      if (!nodes.has(key)) nodes.set(key, n);
      const seg = p.segments[i];
      const next = p.nodes[i + 1];
      if (!seg || !next) return;
      const id = `${key}->${nodeKey(next)}:${seg.state}`;
      const e = edges.get(id) ?? { id, source: key, target: nodeKey(next), state: seg.state, notes: [], gap: false, lane: 0, lanes: 1, services: [] };
      for (const note of seg.notes) if (!e.notes.includes(note)) e.notes.push(note);
      e.gap = e.gap || gaps.has(i);
      if (!e.services.includes(p.serviceName)) e.services.push(p.serviceName);
      edges.set(id, e);
    });
  }
  // Lanes: the edges sharing the same two nodes, in order of appearance.
  const pairs = new Map<string, GraphEdge[]>();
  for (const e of edges.values()) pairs.set(`${e.source}->${e.target}`, [...(pairs.get(`${e.source}->${e.target}`) ?? []), e]);
  for (const group of pairs.values()) group.forEach((e, i) => { e.lane = i; e.lanes = group.length; });
  // Columns actually used (no empty WAF column), rows by order of first appearance, each column centred on the tallest.
  const used = [...new Set([...nodes.values()].map((n) => COLUMN[n.kind]))].sort((a, b) => a - b);
  const perColumn = new Map<number, string[]>();
  for (const [key, n] of nodes) { const c = used.indexOf(COLUMN[n.kind]); perColumn.set(c, [...(perColumn.get(c) ?? []), key]); }
  const rows = Math.max(1, ...[...perColumn.values()].map((k) => k.length));
  const graphNodes: GraphNode[] = [];
  for (const [column, keys] of perColumn) keys.forEach((key, row) => graphNodes.push({ id: key, node: nodes.get(key)!, column, row, y: row + (rows - keys.length) / 2 }));
  return { nodes: graphNodes, edges: [...edges.values()], columns: used.length, rows, listed, wafBypassed: [...bypassed] };
}
