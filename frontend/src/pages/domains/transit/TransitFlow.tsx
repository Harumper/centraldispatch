// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The domain's TLS transit as ONE connected flow (React Flow, read only — like the canvas): the hops as calm cards, the
 * segments as coloured edges carrying their padlock. fitView, pan by drag, no zoom, nothing draggable / connectable /
 * selectable; positions are DETERMINISTIC (transitLayout: fixed node size, fixed columns and rows) and the frame is
 * sized from them; on a narrow screen it scrolls / pans horizontally.
 */
import { useMemo } from 'react';
import ReactFlow, { ReactFlowProvider, type Edge, type Node } from 'reactflow';
import 'reactflow/dist/style.css';
import type { GraphEdge, TransitGraph } from '../../../lib/transitGraph';
import TransitHopNode, { type HopData } from './TransitHopNode';
import TransitSegmentEdge from './TransitSegmentEdge';
import { frameRem, nodePosition } from './transitLayout';

const nodeTypes = { hop: TransitHopNode };
const edgeTypes = { segment: TransitSegmentEdge };

export default function TransitFlow({ graph, showAgent }: { graph: TransitGraph; showAgent: boolean }) {
  const nodes = useMemo<Node<HopData>[]>(() => graph.nodes.map((n) => ({
    id: n.id, type: 'hop', position: nodePosition(n), data: { node: n.node, showAgent }, draggable: false, selectable: false, connectable: false,
  })), [graph.nodes, showAgent]);
  const edges = useMemo<Edge<GraphEdge>[]>(() => graph.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, type: 'segment', data: e, selectable: false, focusable: false })), [graph.edges]);
  const frame = frameRem(graph);
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface-tertiary/30" data-testid="transit-flow">
      <div style={{ height: `${frame.height}rem`, minWidth: `${frame.width}rem` }}>
        <ReactFlowProvider>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} fitView fitViewOptions={{ padding: 0.08 }} minZoom={0.5}
            nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} panOnDrag zoomOnScroll={false} zoomOnPinch={false}
            zoomOnDoubleClick={false} panOnScroll={false} preventScrolling={false} maxZoom={1} proOptions={{ hideAttribution: true }} />
        </ReactFlowProvider>
      </div>
    </div>
  );
}
