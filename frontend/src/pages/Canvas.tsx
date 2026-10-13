// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useCallback, useEffect, useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  ConnectionMode,
  ReactFlowProvider,
  BackgroundVariant,
  useReactFlow,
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
import EdgeFlowPanel from './canvas/EdgeFlowPanel';
import { popoverSelectionFor, nodeAnchor, pointAnchor } from './canvas/canvasSelection';
import InternetPopover from './canvas/InternetPopover';
import CertManagerPopover from './canvas/CertManagerPopover';
import CaPopover from './canvas/CaPopover';
import { flowSelectionFor } from '../stores/canvasEdgeFlow';
import { useCanvasWindows, CanvasWindowsContext } from './canvas/useCanvasWindows';
import CanvasLeaderLines from './canvas/CanvasLeaderLines';
import { useMeasuredLayout } from './canvas/useMeasuredLayout';
import DomainPopover from './canvas/DomainPopover';
import ServicePopover from './canvas/ServicePopover';
import { useCanvasRecreate } from './canvas/useCanvasRecreate';
import { useCanvasData } from './canvas/useCanvasData';
import { useQueryClient } from '@tanstack/react-query';
import { nodeDestination } from '../lib/canvasNavigation';
import { wafRuntime } from '../lib/nodeState';
import type { WafStatusData } from '../hooks/useWafStatus';
import type { InstanceVersionInfo } from '../types/models';
import SilhouetteNode from '../components/nodes/SilhouetteNode';
import { useAuthStore } from '../stores/authStore';
import { CertLayerContext, useCertLayerState } from './canvas/certLayer';
import { useIssuanceOverlay } from './canvas/issuanceOverlay';
import CertManagerNode from '../components/nodes/CertManagerNode';
import CaNode from '../components/nodes/CaNode';
import OverlayNode from '../components/nodes/OverlayNode';
import { useEeOverlays } from './canvas/eeOverlays';
import { certManagerNodeData } from '../stores/canvasCertManagerNode';

const nodeTypes = {
  traefikNode: TraefikNode,
  domainNode: DomainNode,
  domainBlockNode: DomainBlockNode,
  serviceNode: ServiceNode,
  serviceGroupNode: ServiceGroupNode,
  serviceContainerNode: ServiceContainerNode,
  internetNode: InternetNode,
  wafNode: WafNode,
  silhouetteNode: SilhouetteNode,
  certManagerNode: CertManagerNode, // UI-3b: cd-certs under the cert layer
  caNode: CaNode, // lot 2: the CA cd-certs issues from (its outgoing link)
  overlayNode: OverlayNode, // UI-4c: the Pro modules' ephemeral overlays (HA, backend agents)
};

const edgeTypes = {
  switchEdge: SwitchEdge,
  masterBusEdge: MasterBusEdge,
};

/** MiniMap node color resolver. */
function minimapNodeColor(node: { type?: string; data: Record<string, unknown> }): string {
  if (node.type === 'internetNode') return '#10b981';
  if (node.type === 'silhouetteNode') return '#4b5563';
  if (node.type === 'traefikNode') {
    return node.data.role === 'MASTER' ? '#a855f7' : '#3b82f6';
  }
  if (node.type === 'wafNode') return '#f59e0b';
  if (node.type === 'certManagerNode') return '#22d3ee';
  if (node.type === 'caNode') return '#9ca3af';
  if (node.type === 'domainBlockNode') return '#22c55e';
  if (node.type === 'serviceNode') {
    return node.data.status === 'ONLINE' ? '#22c55e' : '#ef4444';
  }
  return '#22c55e';
}

export default function Canvas() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [legendOpen, setLegendOpen] = useState(false);
  const certLayer = useCertLayerState(); // UI-3a: the certificate layer (toolbar toggle; read by the domain blocks)
  // UI-3b: cd-certs as a node while the layer is on — rebuilt only when what it SHOWS changes (not every heartbeat)
  const cmData = certLayer.layer.on ? certManagerNodeData(certLayer.layer.status) : null;
  const cmKey = JSON.stringify(cmData);
  const certManagerNode = useMemo(() => cmData, [cmKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Interactive canvas (A1): single click → a draggable detail window next to the element (container
  // stats, domain / service details, edge flow). Several at once (max 3), Esc closes the last one.
  const win = useCanvasWindows();
  const { screenToFlowPosition } = useReactFlow();
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const onNodeClick = useCallback((e: React.MouseEvent, node: Node) => {
    const sel = popoverSelectionFor(node as { type?: string; data: Record<string, unknown> });
    // Delegation: a client's « open » links lead to « My perimeter », not to the admin pages.
    if (sel && client && (sel.kind === 'domain' || sel.kind === 'service')) sel.sel.destination = '/perimeter';
    if (sel) win.open(sel, nodeAnchor(e, node.id), { kind: 'node', nodeId: node.id });
  }, [win, client]);
  const onEdgeClick = useCallback((e: React.MouseEvent, edge: Edge) => {
    const sel = flowSelectionFor(edge);
    // A2: the leader line keeps pointing at the CLICK point (an edge's box spans its whole path), kept in flow coords.
    if (sel) win.open({ kind: 'flow', sel }, pointAnchor(e), { kind: 'flow', ...screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
  }, [win, screenToFlowPosition]);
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
    handleConnect, handleRefresh,
  } = useCanvasData(showInternet, selectedDomain, certManagerNode);
  // UI-3b: the selected domain's issuance path (an overlay edge + the lock on the terminating node)
  const overlay = useIssuanceOverlay(certLayer.layer, nodes);
  // UI-4c: the Pro modules' overlays (HA around a selected Master, backend agents of a selected domain)
  const ee = useEeOverlays(nodes);
  const shownNodes = useMemo(() => (ee.overlay.nodes.length ? [...nodes, ...ee.overlay.nodes] : nodes), [nodes, ee.overlay.nodes]);
  const shownEdges = useMemo(() => (overlay.edges.length || ee.overlay.edges.length ? [...edges, ...overlay.edges, ...ee.overlay.edges] : edges), [edges, overlay.edges, ee.overlay.edges]);
  const layerValue = useMemo(() => ({ ...certLayer.layer, lock: overlay.lock }), [certLayer.layer, overlay.lock]);

  // Layout Lot 2: measure → relayout → reveal; fitView once on the first reveal and on each domain change.
  useMeasuredLayout(selectedDomain);

  // A3: a window whose node/edge left the canvas (view or domain switch, deletion, SSE refetch) closes itself.
  useEffect(() => { win.prune(nodes, edges); }, [nodes, edges, win]);

  // Lot 3: an alerting node opens the tab that fixes it (runtime states read from the
  // react-query cache the nodes already filled); a healthy node opens the default view.
  const onNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (client) { if (node.type !== 'silhouetteNode' && node.type !== 'internetNode') navigate('/perimeter'); return; }
      const target = nodeDestination(node as { type?: string; data: Record<string, unknown> }, {
        wafRuntime: (id) => { const q = queryClient.getQueryState(['waf-status', id]); return q ? wafRuntime({ data: q.data as WafStatusData | undefined, isError: q.status === 'error' }) : undefined; },
        recreateRequired: (id) => (queryClient.getQueryData(['traefik-instance-version', id]) as InstanceVersionInfo | undefined)?.staticConfig?.recreateRequired ?? undefined,
      });
      if (target) navigate(target);
    },
    [navigate, queryClient, client]
  );

  return (
    <div className="h-screen w-full relative" ref={win.containerRef} data-tour="canvas">
      <CertLayerContext.Provider value={layerValue}>
      {ee.controllers}
      <ReactFlow
        nodes={shownNodes}
        edges={shownEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={client ? undefined : handleConnect}
        nodesConnectable={!client} // delegation: a client cannot re-wire anything (the server refuses it anyway)
        nodesDraggable={false} // the measured auto-layout owns node positions; detail windows stay draggable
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
          certLayerOn={certLayer.layer.on}
          onToggleCertLayer={certLayer.toggle}
        />
        <CanvasLegend open={legendOpen} onClose={() => setLegendOpen(false)} certLayer={certLayer.layer.on} />
      </ReactFlow>
      </CertLayerContext.Provider>
      <CanvasWindowsContext.Provider value={win}>
        <CanvasLeaderLines />
        {win.windows.map((w) => {
          const close = () => win.close(w.id);
          switch (w.selection.kind) {
            case 'container': return <NodeStatsPanel key={w.id} windowId={w.id} selection={w.selection.sel} onClose={close} onRecreate={recreate} recreateDisabled={recreatePending} />;
            case 'flow': return <EdgeFlowPanel key={w.id} windowId={w.id} selection={w.selection.sel} onClose={close} />;
            case 'domain': return <DomainPopover key={w.id} windowId={w.id} selection={w.selection.sel} onClose={close} />;
            case 'service': return <ServicePopover key={w.id} windowId={w.id} selection={w.selection.sel} onClose={close} />;
            case 'internet': return <InternetPopover key={w.id} windowId={w.id} onClose={close} />;
            case 'certManager': return <CertManagerPopover key={w.id} windowId={w.id} onClose={close} />;
            case 'ca': return <CaPopover key={w.id} windowId={w.id} directory={w.selection.sel.directory} onClose={close} />;
          }
        })}
      </CanvasWindowsContext.Provider>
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
