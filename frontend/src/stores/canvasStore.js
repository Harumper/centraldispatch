import { create } from 'zustand';
import {
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
} from 'reactflow';

// Helper function to determine best handles based on relative positions
// Now using simplified handle IDs: top, bottom, left, right
const getBestHandles = (sourcePos, targetPos) => {
  const dx = targetPos.x - sourcePos.x;
  const dy = targetPos.y - sourcePos.y;

  // Determine primary direction
  const isMoreHorizontal = Math.abs(dx) > Math.abs(dy);

  let sourceHandle, targetHandle;

  if (isMoreHorizontal) {
    if (dx > 0) {
      // Target is to the right
      sourceHandle = 'right';
      targetHandle = 'left';
    } else {
      // Target is to the left
      sourceHandle = 'left';
      targetHandle = 'right';
    }
  } else {
    if (dy > 0) {
      // Target is below
      sourceHandle = 'bottom';
      targetHandle = 'top';
    } else {
      // Target is above
      sourceHandle = 'top';
      targetHandle = 'bottom';
    }
  }

  return { sourceHandle, targetHandle };
};

export const useCanvasStore = create((set, get) => ({
  nodes: [],
  edges: [],
  selectedNode: null,
  internetNode: null, // Track the internet node separately

  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),
  setSelectedNode: (node) => set({ selectedNode: node }),

  // Toggle edge enabled state
  toggleEdge: (edgeId) => {
    const edges = get().edges;
    const updatedEdges = edges.map((edge) => {
      if (edge.id === edgeId) {
        const newEnabled = edge.data?.enabled !== false ? false : true;
        return {
          ...edge,
          animated: newEnabled,
          data: { ...edge.data, enabled: newEnabled },
        };
      }
      return edge;
    });
    set({ edges: updatedEdges });
    return updatedEdges.find((e) => e.id === edgeId)?.data?.enabled;
  },

  // Set edge enabled state explicitly
  setEdgeEnabled: (edgeId, enabled) => {
    const edges = get().edges;
    const updatedEdges = edges.map((edge) => {
      if (edge.id === edgeId) {
        return {
          ...edge,
          animated: enabled,
          data: { ...edge.data, enabled },
        };
      }
      return edge;
    });
    set({ edges: updatedEdges });
  },

  // Add the Internet node to the canvas
  addInternetNode: (position = { x: 100, y: -100 }) => {
    const existingInternet = get().nodes.find((n) => n.type === 'internetNode');
    if (existingInternet) {
      return existingInternet; // Already exists
    }

    const internetNode = {
      id: 'internet-main',
      type: 'internetNode',
      position,
      data: {
        name: 'Internet',
        status: 'ONLINE',
      },
      draggable: true,
    };

    set({
      nodes: [internetNode, ...get().nodes],
      internetNode,
    });
    return internetNode;
  },

  // Remove the Internet node
  removeInternetNode: () => {
    set({
      nodes: get().nodes.filter((n) => n.type !== 'internetNode'),
      edges: get().edges.filter((e) => e.source !== 'internet-main' && e.target !== 'internet-main'),
      internetNode: null,
    });
  },

  // Connect Internet to a Traefik instance (main entrypoint)
  connectInternetToTraefik: (traefikNodeId) => {
    const nodes = get().nodes;
    const edges = get().edges;

    const internetNode = nodes.find((n) => n.id === 'internet-main');
    const traefikNode = nodes.find((n) => n.id === traefikNodeId);

    if (!internetNode || !traefikNode) return false;

    // Check if connection already exists
    const existingEdge = edges.find(
      (e) => e.source === 'internet-main' && e.target === traefikNodeId
    );
    if (existingEdge) return false;

    const { sourceHandle, targetHandle } = getBestHandles(
      internetNode.position,
      traefikNode.position
    );

    const newEdge = {
      id: `edge-internet-${traefikNodeId}`,
      source: 'internet-main',
      target: traefikNodeId,
      sourceHandle,
      targetHandle,
      type: 'switchEdge', // Use our custom switch edge
      animated: true,
      data: { enabled: true, label: 'Entrypoint' },
      style: { stroke: '#22c55e', strokeWidth: 2 },
    };

    set({ edges: [...edges, newEdge] });
    return true;
  },

  // Disconnect Internet from a Traefik instance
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

    // Check if any node position changed (drag)
    const positionChanges = changes.filter(
      (c) => c.type === 'position' && c.position
    );

    if (positionChanges.length > 0) {
      // Recalculate handles for edges connected to moved nodes
      const movedNodeIds = positionChanges.map((c) => c.id);
      const currentEdges = get().edges;

      const updatedEdges = currentEdges.map((edge) => {
        // Check if this edge is connected to a moved node
        if (movedNodeIds.includes(edge.source) || movedNodeIds.includes(edge.target)) {
          const sourceNode = newNodes.find((n) => n.id === edge.source);
          const targetNode = newNodes.find((n) => n.id === edge.target);

          if (sourceNode && targetNode) {
            const { sourceHandle, targetHandle } = getBestHandles(
              sourceNode.position,
              targetNode.position
            );
            return { ...edge, sourceHandle, targetHandle };
          }
        }
        return edge;
      });

      set({ edges: updatedEdges });
    }
  },

  onEdgesChange: (changes) => {
    set({
      edges: applyEdgeChanges(changes, get().edges),
    });
  },

  onConnect: (connection) => {
    // Prevent self-connections
    if (connection.source === connection.target) {
      return 'invalid';
    }

    const currentEdges = get().edges;
    const currentNodes = get().nodes;

    // Find source and target nodes to get their positions
    const sourceNode = currentNodes.find(n => n.id === connection.source);
    const targetNode = currentNodes.find(n => n.id === connection.target);

    if (!sourceNode || !targetNode) {
      return 'invalid';
    }

    // Calculate best handles based on node positions
    const { sourceHandle, targetHandle } = getBestHandles(
      sourceNode.position,
      targetNode.position
    );

    // Check if a connection already exists between these two nodes (in either direction, regardless of handles)
    const existingEdgeIndex = currentEdges.findIndex(
      (edge) =>
        (edge.source === connection.source && edge.target === connection.target) ||
        (edge.source === connection.target && edge.target === connection.source)
    );

    // Determine edge color based on connection type
    let strokeColor = '#0ea5e9'; // Default cyan for Traefik → Domain
    if (connection.source?.startsWith('domain-')) {
      strokeColor = '#f97316'; // Orange for Domain → Service
    } else if (connection.source?.startsWith('traefik-') && connection.target?.startsWith('traefik-')) {
      strokeColor = '#10b981'; // Green for Traefik → Traefik
    }

    if (existingEdgeIndex !== -1) {
      // Update existing connection with recalculated handles
      const existingEdge = currentEdges[existingEdgeIndex];
      const updatedEdges = [...currentEdges];

      // If same direction, just update handles
      if (existingEdge.source === connection.source) {
        updatedEdges[existingEdgeIndex] = {
          ...existingEdge,
          sourceHandle,
          targetHandle,
        };
      } else {
        // Reverse direction - swap source/target and use recalculated handles
        updatedEdges[existingEdgeIndex] = {
          ...existingEdge,
          source: connection.source,
          target: connection.target,
          sourceHandle,
          targetHandle,
          id: `edge-${connection.source}-${connection.target}`,
        };
      }
      set({ edges: updatedEdges });
      return 'updated';
    }

    // Add new connection with calculated handles
    const newEdge = {
      ...connection,
      id: `edge-${connection.source}-${connection.target}`,
      sourceHandle,
      targetHandle,
      type: 'smoothstep',
      animated: true,
      style: { stroke: strokeColor, strokeWidth: 2 },
    };

    set({
      edges: [...currentEdges, newEdge],
    });

    return 'created';
  },

  // Check if a connection between two nodes already exists
  hasConnection: (nodeA, nodeB) => {
    const edges = get().edges;
    return edges.some(
      (edge) =>
        (edge.source === nodeA && edge.target === nodeB) ||
        (edge.source === nodeB && edge.target === nodeA)
    );
  },

  addTraefikNode: (traefik) => {
    const newNode = {
      id: `traefik-${traefik.id}`,
      type: 'traefikNode',
      position: { x: traefik.positionX || 0, y: traefik.positionY || 0 },
      data: traefik,
    };
    set({ nodes: [...get().nodes, newNode] });
  },

  addDomainNode: (domain) => {
    const newNode = {
      id: `domain-${domain.id}`,
      type: 'domainNode',
      position: { x: domain.positionX || 200, y: domain.positionY || 100 },
      data: domain,
    };
    set({ nodes: [...get().nodes, newNode] });
  },

  addServiceNode: (service) => {
    const newNode = {
      id: `service-${service.id}`,
      type: 'serviceNode',
      position: { x: service.positionX || 600, y: service.positionY || 100 },
      data: service,
    };
    set({ nodes: [...get().nodes, newNode] });
  },

  updateNodePosition: (nodeId, position) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId
          ? { ...node, position }
          : node
      ),
    });
  },

  updateNodeData: (nodeId, data) => {
    set({
      nodes: get().nodes.map((node) =>
        node.id === nodeId
          ? { ...node, data: { ...node.data, ...data } }
          : node
      ),
    });
  },

  removeNode: (nodeId) => {
    set({
      nodes: get().nodes.filter((node) => node.id !== nodeId),
      edges: get().edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId
      ),
    });
  },

  clearCanvas: () => set({ nodes: [], edges: [], selectedNode: null }),

  // Threshold for grouping services
  SERVICE_GROUP_THRESHOLD: 5,

  // Load data from API and create nodes/edges
  loadFromApi: (traefikInstances, domains, services = [], canvasState = null) => {
    const nodes = [];
    const edges = [];
    const SERVICE_GROUP_THRESHOLD = 5;

    // Build position maps for handle calculation
    const traefikPositions = {};
    const domainPositions = {};
    const servicePositions = {};
    const serviceGroupPositions = {};

    // Add Traefik nodes
    traefikInstances.forEach((traefik) => {
      const position = { x: traefik.positionX || 100, y: traefik.positionY || 100 };
      traefikPositions[traefik.id] = position;
      nodes.push({
        id: `traefik-${traefik.id}`,
        type: 'traefikNode',
        position,
        data: traefik,
      });
    });

    // Track WAF nodes and positions
    const wafPositions = {};

    // Add WAF nodes for dispatchers with WAF enabled
    traefikInstances.forEach((traefik) => {
      if (traefik.wafEnabled && traefik.wafContainerName && traefik.parentId) {
        const parentPos = traefikPositions[traefik.parentId];
        const dispatcherPos = traefikPositions[traefik.id];

        if (parentPos && dispatcherPos) {
          // Position WAF node between parent and dispatcher
          const wafPosition = {
            x: (parentPos.x + dispatcherPos.x) / 2,
            y: (parentPos.y + dispatcherPos.y) / 2,
          };
          wafPositions[traefik.id] = wafPosition;

          nodes.push({
            id: `waf-${traefik.id}`,
            type: 'wafNode',
            position: wafPosition,
            data: {
              containerName: traefik.wafContainerName,
              mode: traefik.wafMode,
              level: traefik.wafLevel,
              dispatcherName: traefik.name,
              dispatcherId: traefik.id,
            },
          });
        }
      }
    });

    // Add edges for Traefik parent-child relationships (with WAF if enabled)
    traefikInstances.forEach((traefik) => {
      if (traefik.parentId && traefikPositions[traefik.parentId]) {
        const sourcePos = traefikPositions[traefik.parentId];
        const targetPos = traefikPositions[traefik.id];

        // Check if this dispatcher has WAF enabled
        if (traefik.wafEnabled && traefik.wafContainerName && wafPositions[traefik.id]) {
          const wafPos = wafPositions[traefik.id];

          // Edge: Master → WAF
          const { sourceHandle: sh1, targetHandle: th1 } = getBestHandles(sourcePos, wafPos);
          edges.push({
            id: `edge-traefik-${traefik.parentId}-waf-${traefik.id}`,
            source: `traefik-${traefik.parentId}`,
            target: `waf-${traefik.id}`,
            sourceHandle: sh1,
            targetHandle: th1,
            type: 'smoothstep',
            animated: true,
            style: { stroke: '#f59e0b', strokeWidth: 2 }, // Amber for WAF connections
          });

          // Edge: WAF → Dispatcher
          const { sourceHandle: sh2, targetHandle: th2 } = getBestHandles(wafPos, targetPos);
          edges.push({
            id: `edge-waf-${traefik.id}-traefik-${traefik.id}`,
            source: `waf-${traefik.id}`,
            target: `traefik-${traefik.id}`,
            sourceHandle: sh2,
            targetHandle: th2,
            type: 'smoothstep',
            animated: true,
            style: { stroke: '#f59e0b', strokeWidth: 2 }, // Amber for WAF connections
          });
        } else {
          // No WAF - direct connection
          const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos, 'traefik', 'traefik');
          edges.push({
            id: `edge-traefik-${traefik.parentId}-${traefik.id}`,
            source: `traefik-${traefik.parentId}`,
            target: `traefik-${traefik.id}`,
            sourceHandle,
            targetHandle,
            type: 'smoothstep',
            animated: true,
            style: { stroke: '#10b981', strokeWidth: 2 },
          });
        }
      }
    });

    // Add Domain nodes
    domains.forEach((domain) => {
      const position = { x: domain.positionX || 400, y: domain.positionY || 100 };
      console.log(`[Canvas] Loading domain ${domain.name}: x=${domain.positionX}, y=${domain.positionY} -> position:`, position);
      domainPositions[domain.id] = position;
      nodes.push({
        id: `domain-${domain.id}`,
        type: 'domainNode',
        position,
        data: domain,
      });
    });

    // Add edges from Traefik to Domain
    domains.forEach((domain) => {
      if (domain.traefikId && traefikPositions[domain.traefikId]) {
        const sourcePos = traefikPositions[domain.traefikId];
        const targetPos = domainPositions[domain.id];
        const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos, 'traefik', 'domain');

        edges.push({
          id: `edge-domain-${domain.id}`,
          source: `traefik-${domain.traefikId}`,
          target: `domain-${domain.id}`,
          sourceHandle,
          targetHandle,
          type: 'smoothstep',
          animated: true,
          style: { stroke: '#0ea5e9', strokeWidth: 2 },
        });
      }
    });

    // Count services per domain to decide grouping
    const servicesByDomain = {};
    services.forEach((service) => {
      service.routes?.forEach((route) => {
        if (route.domainId) {
          if (!servicesByDomain[route.domainId]) {
            servicesByDomain[route.domainId] = [];
          }
          // Avoid duplicates
          if (!servicesByDomain[route.domainId].find((s) => s.id === service.id)) {
            servicesByDomain[route.domainId].push(service);
          }
        }
      });
    });

    // Track which services are grouped (to avoid duplicate nodes)
    const groupedServiceIds = new Set();
    const processedDomainGroups = new Set();

    // Create service groups for domains with many services
    Object.entries(servicesByDomain).forEach(([domainId, domainServices]) => {
      if (domainServices.length >= SERVICE_GROUP_THRESHOLD) {
        // Create a grouped service node
        const domain = domains.find((d) => d.id === domainId);
        const groupId = `service-group-${domainId}`;

        // Use saved position from canvasState, or calculate from domain position
        const savedGroupPos = canvasState?.serviceGroups?.[groupId]?.position;
        const domainPos = domainPositions[domainId] || { x: 400, y: 100 };
        const position = savedGroupPos || { x: domainPos.x + 300, y: domainPos.y };

        serviceGroupPositions[groupId] = position;
        processedDomainGroups.add(domainId);

        nodes.push({
          id: groupId,
          type: 'serviceGroupNode',
          position,
          data: {
            name: domain ? `${domain.name} Services` : 'Services',
            domainId,
            services: domainServices,
          },
        });

        // Mark these services as grouped
        domainServices.forEach((s) => groupedServiceIds.add(s.id));

        // Add single edge from domain to group
        const { sourceHandle, targetHandle } = getBestHandles(domainPos, position);
        edges.push({
          id: `edge-group-${domainId}`,
          source: `domain-${domainId}`,
          target: groupId,
          sourceHandle,
          targetHandle,
          type: 'smoothstep',
          animated: true,
          style: { stroke: '#f97316', strokeWidth: 2 },
          label: `${domainServices.length} services`,
          labelStyle: { fill: '#9ca3af', fontSize: 10 },
          labelBgStyle: { fill: '#1f2937', fillOpacity: 0.8 },
        });
      }
    });

    // Add individual Service nodes (only for non-grouped services)
    services.forEach((service) => {
      if (groupedServiceIds.has(service.id)) return; // Skip grouped services

      const position = { x: service.positionX || 700, y: service.positionY || 100 };
      servicePositions[service.id] = position;
      nodes.push({
        id: `service-${service.id}`,
        type: 'serviceNode',
        position,
        data: service,
      });
    });

    // Add edges from Domain to individual Services (non-grouped only)
    services.forEach((service) => {
      if (groupedServiceIds.has(service.id)) return; // Skip grouped services

      if (service.routes?.length > 0) {
        service.routes.forEach((route) => {
          if (route.domainId && domainPositions[route.domainId]) {
            // Skip if this domain has a service group
            if (processedDomainGroups.has(route.domainId)) return;

            const sourcePos = domainPositions[route.domainId];
            const targetPos = servicePositions[service.id];
            const { sourceHandle, targetHandle } = getBestHandles(sourcePos, targetPos);

            edges.push({
              id: `edge-service-${service.id}-domain-${route.domainId}-${route.id || route.subdomain}`,
              source: `domain-${route.domainId}`,
              target: `service-${service.id}`,
              sourceHandle,
              targetHandle,
              type: 'smoothstep',
              animated: true,
              style: { stroke: '#f97316', strokeWidth: 2 },
              label: route.subdomain === '@' ? '/' : route.subdomain,
              labelStyle: { fill: '#9ca3af', fontSize: 10 },
              labelBgStyle: { fill: '#1f2937', fillOpacity: 0.8 },
            });
          }
        });
      }
    });

    set({ nodes, edges });
  },
}));
