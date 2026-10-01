import { useState, useCallback, useEffect } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ConnectionMode,
  ReactFlowProvider,
  useReactFlow,
  BackgroundVariant,
} from 'reactflow';
import type { Node, Edge } from 'reactflow';
import 'reactflow/dist/style.css';
import { useNavigate } from 'react-router-dom';
import TraefikNode from '../components/nodes/TraefikNode';
import DomainNode from '../components/nodes/DomainNode';
import DomainBlockNode from '../components/nodes/DomainBlockNode';
import ServiceNode from '../components/nodes/ServiceNode';
import ServiceGroupNode from '../components/nodes/ServiceGroupNode';
import ServiceContainerNode from '../components/nodes/ServiceContainerNode';
import InternetNode from '../components/nodes/InternetNode';
import WafNode from '../components/nodes/WafNode';
import SwitchEdge from '../components/edges/SwitchEdge';
import MasterBusEdge from '../components/edges/MasterBusEdge';
import CanvasToolbar from './canvas/CanvasToolbar';
import CanvasLegend from './canvas/CanvasLegend';
import NodeStatsPanel from './canvas/NodeStatsPanel';
import { statsSelectionFor, type StatsSelection } from './canvas/nodeStats';
import EdgeFlowPanel from './canvas/EdgeFlowPanel';
import { flowSelectionFor, type EdgeFlowSelection } from '../stores/canvasEdgeFlow';
import { useCanvasRecreate } from './canvas/useCanvasRecreate';
import { useCanvasData } from './canvas/useCanvasData';
import { useQueryClient } from '@tanstack/react-query';
import { nodeDestination } from '../lib/canvasNavigation';
import { wafRuntime } from '../lib/nodeState';
import type { WafStatusData } from '../hooks/useWafStatus';
import type { InstanceVersionInfo } from '../types/models';

const nodeTypes = {
  traefikNode: TraefikNode,
  domainNode: DomainNode,
  domainBlockNode: DomainBlockNode,
  serviceNode: ServiceNode,
  serviceGroupNode: ServiceGroupNode,
  serviceContainerNode: ServiceContainerNode,
  internetNode: InternetNode,
  wafNode: WafNode,
};

const edgeTypes = {
  switchEdge: SwitchEdge,
  masterBusEdge: MasterBusEdge,
};

/** MiniMap node color resolver. */
function minimapNodeColor(node: { type?: string; data: Record<string, unknown> }): string {
  if (node.type === 'internetNode') return '#10b981';
  if (node.type === 'traefikNode') {
    return node.data.role === 'MASTER' ? '#a855f7' : '#3b82f6';
  }
  if (node.type === 'wafNode') return '#f59e0b';
  if (node.type === 'domainBlockNode') return '#22c55e';
  if (node.type === 'serviceNode') {
    return node.data.status === 'ONLINE' ? '#22c55e' : '#ef4444';
  }
  return '#22c55e';
}

export default function Canvas() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { fitView } = useReactFlow();

  const [legendOpen, setLegendOpen] = useState(false);
  // Interactive Lot 2: single click on a container node → live stats side panel (double click still navigates).
  const [statsSelection, setStatsSelection] = useState<StatsSelection | null>(null);
  // Interactive Lot 3: single click on an edge → the same panel in "flow" mode (Traefik metrics). One panel at a time.
  const [flowSelection, setFlowSelection] = useState<EdgeFlowSelection | null>(null);
  const onNodeClick = useCallback((_e: React.MouseEvent, node: Node) => {
    const sel = statsSelectionFor(node as { type?: string; data: Record<string, unknown> });
    setStatsSelection(sel);
    if (sel) setFlowSelection(null);
  }, []);
  const onEdgeClick = useCallback((_e: React.MouseEvent, edge: Edge) => {
    const sel = flowSelectionFor(edge);
    setFlowSelection(sel);
    if (sel) setStatsSelection(null);
  }, []);
  const closeStats = useCallback(() => { setStatsSelection(null); setFlowSelection(null); }, []);
  // Actionable panel: Recreate from the canvas = the B4 action with its confirmation and progress modal.
  const { recreate, pending: recreatePending, modal: recreateModal } = useCanvasRecreate();
  const [selectedDomain, _setSelectedDomain] = useState(
    () => localStorage.getItem('canvas-selected-domain') || 'global'
  );
  const setSelectedDomain = (v: string) => {
    _setSelectedDomain(v);
    localStorage.setItem('canvas-selected-domain', v);
  };

  const [showInternet, _setShowInternet] = useState(
    () => localStorage.getItem('canvas-show-internet') !== 'false'
  );
  const setShowInternet = (v: boolean | ((prev: boolean) => boolean)) => {
    _setShowInternet((prev) => {
      const next = typeof v === 'function' ? v(prev) : v;
      localStorage.setItem('canvas-show-internet', String(next));
      return next;
    });
  };

  const {
    nodes, edges, onNodesChange, onEdgesChange,
    domains, pendingChanges, applyAllChanges,
    onNodeDragStop, handleConnect, handleRefresh,
  } = useCanvasData(showInternet, selectedDomain);

  // Fit view when domain selection changes
  useEffect(() => {
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 200);
  }, [selectedDomain, fitView]);

  // Lot 3: an alerting node opens the tab that fixes it (runtime states read from the
  // react-query cache the nodes already filled); a healthy node opens the default view.
  const onNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      const target = nodeDestination(node as { type?: string; data: Record<string, unknown> }, {
        wafRuntime: (id) => { const q = queryClient.getQueryState(['waf-status', id]); return q ? wafRuntime({ data: q.data as WafStatusData | undefined, isError: q.status === 'error' }) : undefined; },
        recreateRequired: (id) => (queryClient.getQueryData(['traefik-instance-version', id]) as InstanceVersionInfo | undefined)?.staticConfig?.recreateRequired ?? undefined,
      });
      if (target) navigate(target);
    },
    [navigate, queryClient]
  );

  return (
    <div className="h-screen w-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeDragStop={onNodeDragStop}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onPaneClick={closeStats}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        snapToGrid
        snapGrid={[20, 20]}
        fitView
        className="bg-surface-primary"
        defaultEdgeOptions={{ type: 'smoothstep' }}
      >
        <Background color="#374151" gap={20} size={1} variant={BackgroundVariant.Dots} />
        <Controls className="bg-surface-secondary border-border" />
        <MiniMap nodeColor={minimapNodeColor} className="bg-surface-secondary border-border" />

        <CanvasToolbar
          selectedDomain={selectedDomain}
          setSelectedDomain={setSelectedDomain}
          domains={domains || []}
          showInternet={showInternet}
          setShowInternet={setShowInternet}
          pendingChanges={pendingChanges}
          applyAllChanges={applyAllChanges}
          onRefresh={handleRefresh}
          legendOpen={legendOpen}
          onToggleLegend={() => setLegendOpen(o => !o)}
        />
        <CanvasLegend open={legendOpen} onClose={() => setLegendOpen(false)} />
      </ReactFlow>
      <NodeStatsPanel selection={statsSelection} onClose={closeStats} onRecreate={recreate} recreateDisabled={recreatePending} />
      {recreateModal}
      <EdgeFlowPanel selection={flowSelection} onClose={closeStats} />
    </div>
  );
}

export function CanvasPage() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
