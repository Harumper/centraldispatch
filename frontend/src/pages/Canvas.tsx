import { useState } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ConnectionMode,
  ReactFlowProvider,
} from 'reactflow';
import 'reactflow/dist/style.css';
import TraefikNode from '../components/nodes/TraefikNode';
import DomainNode from '../components/nodes/DomainNode';
import ServiceNode from '../components/nodes/ServiceNode';
import ServiceGroupNode from '../components/nodes/ServiceGroupNode';
import InternetNode from '../components/nodes/InternetNode';
import WafNode from '../components/nodes/WafNode';
import SwitchEdge from '../components/edges/SwitchEdge';
import RoutesTable from '../components/RoutesTable';
import CanvasToolbar from './canvas/CanvasToolbar';
import CanvasControls from './canvas/CanvasControls';
import { useCanvasData } from './canvas/useCanvasData';
import {
  ArrowPathIcon,
  Squares2X2Icon,
  TableCellsIcon,
} from '@heroicons/react/24/outline';

type ViewMode = 'canvas' | 'table';

const nodeTypes = {
  traefikNode: TraefikNode,
  domainNode: DomainNode,
  serviceNode: ServiceNode,
  serviceGroupNode: ServiceGroupNode,
  internetNode: InternetNode,
  wafNode: WafNode,
};

const edgeTypes = {
  switchEdge: SwitchEdge,
};

/** MiniMap node color resolver. */
function minimapNodeColor(node: { type?: string; data: Record<string, unknown> }): string {
  if (node.type === 'internetNode') return '#10b981';
  if (node.type === 'traefikNode') {
    return node.data.role === 'MASTER' ? '#a855f7' : '#3b82f6';
  }
  if (node.type === 'wafNode') return '#f59e0b';
  if (node.type === 'serviceNode') {
    return node.data.status === 'ONLINE' ? '#22c55e' : '#ef4444';
  }
  return '#22c55e';
}

export default function Canvas() {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [viewMode, _setViewMode] = useState<ViewMode>(() => (localStorage.getItem('canvas-view') as ViewMode) || 'canvas');
  const setViewMode = (v: ViewMode) => { _setViewMode(v); localStorage.setItem('canvas-view', v); };
  const [showServices, _setShowServices] = useState(() => localStorage.getItem('canvas-show-services') !== 'false');
  const setShowServices = (v: boolean | ((prev: boolean) => boolean)) => { _setShowServices(prev => { const next = typeof v === 'function' ? v(prev) : v; localStorage.setItem('canvas-show-services', String(next)); return next; }); };
  const [showInternet, _setShowInternet] = useState(() => localStorage.getItem('canvas-show-internet') !== 'false');
  const setShowInternet = (v: boolean | ((prev: boolean) => boolean)) => { _setShowInternet(prev => { const next = typeof v === 'function' ? v(prev) : v; localStorage.setItem('canvas-show-internet', String(next)); return next; }); };

  const {
    nodes,
    edges,
    selectedNode,
    onNodesChange,
    onEdgesChange,
    domains,
    services,
    pendingChanges,
    applyAllChanges,
    onNodeDragStop,
    handleConnect,
    onNodeClick,
    onPaneClick,
    handleRefresh,
  } = useCanvasData(showInternet);

  // Filter nodes/edges based on service visibility toggle
  const filteredNodes = showServices
    ? nodes
    : nodes.filter((n) => n.type !== 'serviceNode');

  const filteredEdges = showServices
    ? edges
    : edges.filter(
        (e) => !e.source.startsWith('service-') && !e.target.startsWith('service-')
      );

  // Table view
  if (viewMode === 'table') {
    return (
      <div className="h-screen w-full flex flex-col">
        <div className="flex items-center justify-between p-4 bg-gray-800 border-b border-gray-700">
          <h1 className="text-white font-semibold">Routes Table</h1>
          <div className="flex gap-2">
            <div className="flex bg-gray-700 rounded-lg p-1">
              <button
                onClick={() => setViewMode('canvas')}
                className={`flex items-center px-3 py-1.5 rounded transition-colors ${
                  (viewMode as ViewMode) === 'canvas'
                    ? 'bg-primary-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Squares2X2Icon className="h-4 w-4 mr-1" />
                Canvas
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`flex items-center px-3 py-1.5 rounded transition-colors ${
                  viewMode === 'table'
                    ? 'bg-primary-600 text-white'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <TableCellsIcon className="h-4 w-4 mr-1" />
                Table
              </button>
            </div>
            <button
              onClick={handleRefresh}
              className="p-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors"
            >
              <ArrowPathIcon className="h-5 w-5 text-gray-300" />
            </button>
          </div>
        </div>
        <RoutesTable domains={domains} services={services} />
      </div>
    );
  }

  // Canvas view
  return (
    <div className="h-screen w-full">
      <ReactFlow
        nodes={filteredNodes}
        edges={filteredEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeDragStop={onNodeDragStop}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        snapToGrid
        snapGrid={[20, 20]}
        fitView
        className="bg-gray-900"
        defaultEdgeOptions={{ type: 'smoothstep', animated: true }}
      >
        <Background color="#374151" gap={20} size={1} variant={"dots" as any} />
        <Controls className="bg-gray-800 border-gray-700" />
        <MiniMap nodeColor={minimapNodeColor} className="bg-gray-800 border-gray-700" />

        <CanvasToolbar
          viewMode={viewMode}
          setViewMode={setViewMode}
          showInternet={showInternet}
          setShowInternet={setShowInternet}
          showServices={showServices}
          setShowServices={setShowServices}
          pendingChanges={pendingChanges}
          applyAllChanges={applyAllChanges}
          onRefresh={handleRefresh}
          showAddMenu={showAddMenu}
          setShowAddMenu={setShowAddMenu}
        />

        <CanvasControls selectedNode={selectedNode} />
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
