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
import type { Node } from 'reactflow';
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
import EdgeFlowPanel from './canvas/EdgeFlowPanel';
import { useCanvasSelection } from './canvas/useCanvasSelection';
import DomainPopover from './canvas/DomainPopover';
import ServicePopover from './canvas/ServicePopover';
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
  // Interactive canvas: single click → popover anchored to the node (container stats, domain or
  // service details) or at the click point on an edge (flow). One at a time; it follows the canvas
  // and closes on Escape or a short click elsewhere (CanvasPopover), never on a pan/drag.
  const { selection, onNodeClick, onEdgeClick, close: closeStats } = useCanvasSelection();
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
      {selection?.kind === 'container' && <NodeStatsPanel selection={selection.sel} anchor={selection.anchor} onClose={closeStats} onRecreate={recreate} recreateDisabled={recreatePending} />}
      {selection?.kind === 'flow' && <EdgeFlowPanel selection={selection.sel} anchor={selection.anchor} onClose={closeStats} />}
      {selection?.kind === 'domain' && <DomainPopover selection={selection.sel} anchor={selection.anchor} onClose={closeStats} />}
      {selection?.kind === 'service' && <ServicePopover selection={selection.sel} anchor={selection.anchor} onClose={closeStats} />}
      {recreateModal}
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
