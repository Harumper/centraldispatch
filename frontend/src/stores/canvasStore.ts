// SPDX-License-Identifier: AGPL-3.0-or-later
import { create } from 'zustand';
import {
  applyNodeChanges,
  applyEdgeChanges,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
} from 'reactflow';
import { getBestHandles } from './canvasEdgeUtils';
import { buildCanvasFromApi } from './canvasBuildNodes';
import type { CertManagerNodeData } from './canvasCertManagerNode';
import { seedFromCache, reveal, rememberSizes, relayoutIfRowsChanged, settle, type HeightCache } from './measuredLayout';
import type { TraefikInstance, Domain, Service } from '../types/models';

interface CanvasState {
  nodes: Node[];
  edges: Edge[];
  /** Layout Lot 2: measured sizes by node id (survives rebuilds) and nodes still hidden, awaiting measurement. */
  measured: HeightCache;
  pendingMeasure: Set<string>;
  /** Row heights the current positions were computed from (Lot 3 guard: relayout only when they change). */
  appliedRowHeights: number[] | null;
  /** Relayout with the real heights and unhide, in one set(). */
  relayout: () => void;
  /** One frame after a reveal: nodes may animate their next move (transition class). */
  settle: () => void;
  selectedNode: Node | null;
  internetNode: Node | null;
  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;
  setSelectedNode: (node: Node | null) => void;
  toggleEdge: (edgeId: string) => boolean | undefined;
  setEdgeEnabled: (edgeId: string, enabled: boolean) => void;
  addInternetNode: (position?: { x: number; y: number }) => Node;
  removeInternetNode: () => void;
  connectInternetToTraefik: (traefikNodeId: string) => boolean;
  disconnectInternetFromTraefik: (traefikNodeId: string) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => string;
  hasConnection: (nodeA: string, nodeB: string) => boolean;
  addTraefikNode: (traefik: TraefikInstance) => void;
  addDomainNode: (domain: Domain) => void;
  addServiceNode: (service: Service) => void;
  updateNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, data: Record<string, unknown>) => void;
  removeNode: (nodeId: string) => void;
  clearCanvas: () => void;
  loadFromApi: (
    traefikInstances: TraefikInstance[],
    domains: Domain[],
    services?: Service[],
    canvasState?: Record<string, unknown> | null,
    viewMode?: string,
    showInternet?: boolean,
    certManager?: CertManagerNodeData | null
  ) => Promise<void>;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  nodes: [],
  measured: new Map(),
  pendingMeasure: new Set(),
  appliedRowHeights: null,
  relayout: () => {
    const { nodes, edges, measured } = get();
    const { nodes: shown, edges: shownEdges, rowHeights } = reveal(nodes, edges, measured);
    set({ nodes: shown, edges: shownEdges, appliedRowHeights: rowHeights, pendingMeasure: new Set() });
  },
  settle: () => set({ nodes: settle(get().nodes) }),
  edges: [],
  selectedNode: null,
  internetNode: null,

  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),
  setSelectedNode: (node) => set({ selectedNode: node }),

  toggleEdge: (edgeId) => {
    const edges = get().edges;
    const updatedEdges = edges.map((edge) => {
      if (edge.id === edgeId) {
        const newEnabled = edge.data?.enabled !== false ? false : true;
        return { ...edge, animated: newEnabled, data: { ...edge.data, enabled: newEnabled } };
      }
      return edge;
    });
    set({ edges: updatedEdges });
    return updatedEdges.find((e) => e.id === edgeId)?.data?.enabled;
  },

  setEdgeEnabled: (edgeId, enabled) => {
    set({
      edges: get().edges.map((edge) =>
        edge.id === edgeId ? { ...edge, animated: enabled, data: { ...edge.data, enabled } } : edge
      ),
    });
  },

  addInternetNode: (position = { x: 100, y: -100 }) => {
    const existingInternet = get().nodes.find((n) => n.type === 'internetNode');
    if (existingInternet) return existingInternet;

    const internetNode: Node = {
      id: 'internet-main',
      type: 'internetNode',
      position,
      data: { name: 'Internet', status: 'ONLINE' },
      draggable: true,
    };
    set({ nodes: [internetNode, ...get().nodes], internetNode });
    return internetNode;
  },

  removeInternetNode: () => {
    set({
      nodes: get().nodes.filter((n) => n.type !== 'internetNode'),
      edges: get().edges.filter((e) => e.source !== 'internet-main' && e.target !== 'internet-main'),
      internetNode: null,
    });
  },

  connectInternetToTraefik: (traefikNodeId) => {
    const { nodes, edges } = get();
    const internetNode = nodes.find((n) => n.id === 'internet-main');
    const traefikNode = nodes.find((n) => n.id === traefikNodeId);
    if (!internetNode || !traefikNode) return false;

    if (edges.find((e) => e.source === 'internet-main' && e.target === traefikNodeId)) return false;

    const { sourceHandle, targetHandle } = getBestHandles(internetNode.position, traefikNode.position);
    const newEdge: Edge = {
      id: `edge-internet-${traefikNodeId}`,
      source: 'internet-main',
      target: traefikNodeId,
      sourceHandle,
      targetHandle,
      type: 'switchEdge',
      animated: true,
      data: { enabled: true, label: 'Entrypoint' },
      style: { stroke: '#22c55e', strokeWidth: 2 },
    };
    set({ edges: [...edges, newEdge] });
    return true;
  },

  disconnectInternetFromTraefik: (traefikNodeId) => {
    set({
      edges: get().edges.filter(
        (e) => !(e.source === 'internet-main' && e.target === traefikNodeId)
      ),
    });
  },

  onNodesChange: (changes) => {
    const newNodes = applyNodeChanges(changes, get().nodes);
    set({ nodes: newNodes });
    if (changes.some((c) => c.type === 'dimensions')) {
      const { measured, pendingMeasure, edges, appliedRowHeights } = get();
      rememberSizes(newNodes, measured);
      // Lot 3: a visible node grew/shrank (sizes come from the change itself, applied above — not a stale
      // re-read). Rows follow only if their heights really changed; the initial dance keeps its own path.
      if (pendingMeasure.size === 0) {
        const moved = relayoutIfRowsChanged(newNodes, edges, appliedRowHeights);
        if (moved) set({ nodes: moved.nodes, edges: moved.edges, appliedRowHeights: moved.rowHeights });
      }
    }

    const positionChanges = changes.filter(
      (c) => c.type === 'position' && 'position' in c && c.position
    );
    if (positionChanges.length > 0) {
      const movedNodeIds = positionChanges.map((c) => 'id' in c ? c.id : '').filter(Boolean);
      const updatedEdges = get().edges.map((edge) => {
        if (movedNodeIds.includes(edge.source) || movedNodeIds.includes(edge.target)) {
          const sourceNode = newNodes.find((n) => n.id === edge.source);
          const targetNode = newNodes.find((n) => n.id === edge.target);
          if (sourceNode && targetNode) {
            const { sourceHandle, targetHandle } = getBestHandles(sourceNode.position, targetNode.position);
            return { ...edge, sourceHandle, targetHandle };
          }
        }
        return edge;
      });
      set({ edges: updatedEdges });
    }
  },

  onEdgesChange: (changes) => {
    set({ edges: applyEdgeChanges(changes, get().edges) });
  },

  onConnect: (connection) => {
    if (connection.source === connection.target) return 'invalid';

    const currentEdges = get().edges;
    const currentNodes = get().nodes;
    const sourceNode = currentNodes.find(n => n.id === connection.source);
    const targetNode = currentNodes.find(n => n.id === connection.target);
    if (!sourceNode || !targetNode) return 'invalid';

    const { sourceHandle, targetHandle } = getBestHandles(sourceNode.position, targetNode.position);

    const existingEdgeIndex = currentEdges.findIndex(
      (edge) =>
        (edge.source === connection.source && edge.target === connection.target) ||
        (edge.source === connection.target && edge.target === connection.source)
    );

    let strokeColor = '#0ea5e9';
    if (connection.source?.startsWith('domain-')) {
      strokeColor = '#f97316';
    } else if (connection.source?.startsWith('traefik-') && connection.target?.startsWith('traefik-')) {
      strokeColor = '#10b981';
    }

    if (existingEdgeIndex !== -1) {
      const existingEdge = currentEdges[existingEdgeIndex];
      const updatedEdges = [...currentEdges];
      if (existingEdge.source === connection.source) {
        updatedEdges[existingEdgeIndex] = { ...existingEdge, sourceHandle, targetHandle };
      } else {
        updatedEdges[existingEdgeIndex] = {
          ...existingEdge,
          source: connection.source!,
          target: connection.target!,
          sourceHandle,
          targetHandle,
          id: `edge-${connection.source}-${connection.target}`,
        };
      }
      set({ edges: updatedEdges });
      return 'updated';
    }

    const newEdge: Edge = {
      ...connection,
      id: `edge-${connection.source}-${connection.target}`,
      source: connection.source!,
      target: connection.target!,
      sourceHandle,
      targetHandle,
      type: 'smoothstep',
      animated: true,
      style: { stroke: strokeColor, strokeWidth: 2 },
    };
    set({ edges: [...currentEdges, newEdge] });
    return 'created';
  },

  hasConnection: (nodeA, nodeB) => {
    return get().edges.some(
      (edge) =>
        (edge.source === nodeA && edge.target === nodeB) ||
        (edge.source === nodeB && edge.target === nodeA)
    );
  },

  addTraefikNode: (traefik) => {
    set({
      nodes: [...get().nodes, {
        id: `traefik-${traefik.id}`, type: 'traefikNode',
        position: { x: traefik.positionX || 0, y: traefik.positionY || 0 }, data: traefik,
      }],
    });
  },

  addDomainNode: (domain) => {
    set({
      nodes: [...get().nodes, {
        id: `domain-${domain.id}`, type: 'domainNode',
        position: { x: domain.positionX || 200, y: domain.positionY || 100 }, data: domain,
      }],
    });
  },

  addServiceNode: (service) => {
    set({
      nodes: [...get().nodes, {
        id: `service-${service.id}`, type: 'serviceNode',
        position: { x: service.positionX || 600, y: service.positionY || 100 }, data: service,
      }],
    });
  },

  updateNodePosition: (nodeId, position) => {
    set({ nodes: get().nodes.map((n) => n.id === nodeId ? { ...n, position } : n) });
  },

  updateNodeData: (nodeId, data) => {
    set({ nodes: get().nodes.map((n) => n.id === nodeId ? { ...n, data: { ...n.data, ...data } } : n) });
  },

  removeNode: (nodeId) => {
    set({
      nodes: get().nodes.filter((n) => n.id !== nodeId),
      edges: get().edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    });
  },

  clearCanvas: () => set({ nodes: [], edges: [], selectedNode: null }),

  loadFromApi: async (traefikInstances, domains, services = [], canvasState = null, viewMode = 'global', showInternet = true, certManager = null) => {
    const built = await buildCanvasFromApi(traefikInstances, domains, services, canvasState, viewMode, showInternet, undefined, certManager); // UI-3b: cd-certs under the cert layer
    // Lot 2: known nodes come back at their final size and place; only new ones are hidden until measured.
    const { nodes, edges, pending, rowHeights } = seedFromCache(built.nodes, built.edges, get().measured);
    set({ nodes, edges, pendingMeasure: pending, appliedRowHeights: rowHeights });
  },
}));
