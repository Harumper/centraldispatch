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
import CanvasControls from './canvas/CanvasControls';
import { useCanvasData } from './canvas/useCanvasData';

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
  const { fitView } = useReactFlow();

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

  const onNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (node.type === 'traefikNode') navigate(`/containers/${node.data.id}`);
      else if (node.type === 'domainNode' || node.type === 'domainBlockNode') navigate(`/domains/${node.data.id}`);
      else if (node.type === 'serviceNode') navigate(`/services/${node.data.id}`);
    },
    [navigate]
  );

  return (
    <div className="h-screen w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeDragStop={onNodeDragStop}
        onNodeDoubleClick={onNodeDoubleClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        snapToGrid
        snapGrid={[20, 20]}
        fitView
        className="bg-surface-primary"
        defaultEdgeOptions={{ type: 'smoothstep', animated: true }}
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
        />

        <CanvasControls />
      </ReactFlow>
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
