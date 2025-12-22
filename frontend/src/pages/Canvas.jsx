import { useCallback, useEffect, useState } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Panel,
  useReactFlow,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useCanvasStore } from '../stores/canvasStore';
import { traefikApi, domainApi, serviceApi, routeApi, canvasApi } from '../services/api';
import TraefikNode from '../components/nodes/TraefikNode';
import DomainNode from '../components/nodes/DomainNode';
import ServiceNode from '../components/nodes/ServiceNode';
import ServiceGroupNode from '../components/nodes/ServiceGroupNode';
import InternetNode from '../components/nodes/InternetNode';
import WafNode from '../components/nodes/WafNode';
import SwitchEdge from '../components/edges/SwitchEdge';
import RoutesTable from '../components/RoutesTable';
import DockerRoutesPanel from '../components/DockerRoutesPanel';
import {
  PlusIcon,
  ArrowPathIcon,
  XMarkIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  Squares2X2Icon,
  TableCellsIcon,
  EyeIcon,
  EyeSlashIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';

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

export default function Canvas() {
  const queryClient = useQueryClient();
  const { fitView } = useReactFlow();
  const [showAddMenu, setShowAddMenu] = useState(false);

  // View mode: 'canvas' or 'table'
  const [viewMode, setViewMode] = useState('canvas');
  // Show/hide service nodes (compact mode)
  const [showServices, setShowServices] = useState(true);
  // Show/hide Internet node
  const [showInternet, setShowInternet] = useState(true);

  // Route creation modal state
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [pendingRoute, setPendingRoute] = useState(null);
  const [routeForm, setRouteForm] = useState({
    subdomain: '@',
    pathPrefix: '',
    type: 'HTTP',
  });

  const {
    nodes,
    edges,
    selectedNode,
    setSelectedNode,
    onNodesChange,
    onEdgesChange,
    onConnect,
    loadFromApi,
    updateNodePosition,
    addInternetNode,
    removeInternetNode,
    connectInternetToTraefik,
    toggleEdge,
  } = useCanvasStore();

  // Fetch data - refetch on window focus to get latest positions
  const { data: instances, refetch: refetchInstances } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: domains, refetch: refetchDomains } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: services, refetch: refetchServices } = useQuery({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices().then((res) => res.data),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  // Fetch pending changes
  const { data: pendingChanges, refetch: refetchPending } = useQuery({
    queryKey: ['pending-changes'],
    queryFn: () => traefikApi.getPendingChanges().then((res) => res.data),
    refetchInterval: 10000, // Refresh every 10 seconds
  });

  // Fetch full canvas state (connections, service group positions, etc.)
  const { data: canvasState } = useQuery({
    queryKey: ['canvas-state'],
    queryFn: () => canvasApi.getState().then((res) => res.data),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  // Load data into canvas
  useEffect(() => {
    if (instances && domains) {
      loadFromApi(instances, domains, services || [], canvasState);
    }
  }, [instances, domains, services, canvasState, loadFromApi]);

  // Apply persisted connection states to edges
  useEffect(() => {
    if (canvasState?.connections && edges.length > 0) {
      const { setEdges } = useCanvasStore.getState();
      setEdges(
        edges.map((edge) => {
          const savedState = canvasState.connections[edge.id];
          if (savedState) {
            return {
              ...edge,
              animated: savedState.enabled,
              data: { ...edge.data, enabled: savedState.enabled },
            };
          }
          return edge;
        })
      );
    }
  }, [canvasState?.connections]); // Only run when connections change

  // Manage Internet node visibility
  useEffect(() => {
    const hasInternetNode = nodes.some((n) => n.type === 'internetNode');
    if (showInternet && !hasInternetNode && instances?.length > 0) {
      // Find the topmost Traefik node to position Internet above it
      const traefikNodes = nodes.filter((n) => n.type === 'traefikNode');
      if (traefikNodes.length > 0) {
        // Use saved position if available, otherwise calculate default
        let position;
        if (canvasState?.internetNode?.position) {
          position = canvasState.internetNode.position;
        } else {
          const minY = Math.min(...traefikNodes.map((n) => n.position.y));
          const avgX = traefikNodes.reduce((sum, n) => sum + n.position.x, 0) / traefikNodes.length;
          position = { x: avgX, y: minY - 150 };
        }
        addInternetNode(position);

        // Auto-connect to master Traefik instances
        setTimeout(() => {
          traefikNodes.forEach((node) => {
            if (node.data.role === 'MASTER') {
              connectInternetToTraefik(node.id);
            }
          });
        }, 100);
      }
    } else if (!showInternet && hasInternetNode) {
      removeInternetNode();
    }
  }, [showInternet, instances, nodes, addInternetNode, removeInternetNode, connectInternetToTraefik, canvasState]);

  // Position update mutations
  const updateTraefikPosition = useMutation({
    mutationFn: ({ id, position }) => traefikApi.updatePosition(id, position),
  });

  const updateDomainPosition = useMutation({
    mutationFn: ({ id, position }) => domainApi.updatePosition(id, position),
  });

  const updateServicePosition = useMutation({
    mutationFn: ({ id, position }) => serviceApi.updatePosition(id, position),
  });

  // Assign domain to traefik mutation
  const assignDomain = useMutation({
    mutationFn: ({ domainId, traefikId }) =>
      domainApi.assignToTraefik(domainId, traefikId),
    onSuccess: () => {
      toast.success('Domain assigned successfully');
      queryClient.invalidateQueries(['domains']);
      queryClient.invalidateQueries(['traefik-instances']);
      queryClient.invalidateQueries(['pending-changes']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to assign domain');
    },
  });

  // Set traefik parent mutation (for hierarchy)
  const setTraefikParent = useMutation({
    mutationFn: ({ childId, parentId }) =>
      traefikApi.setParent(childId, parentId),
    onSuccess: () => {
      toast.success('Traefik hierarchy updated');
      queryClient.invalidateQueries(['traefik-instances']);
      queryClient.invalidateQueries(['pending-changes']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to set parent');
    },
  });

  // Create route mutation (for domain → service connections)
  const createRoute = useMutation({
    mutationFn: (data) => routeApi.createRoute(data),
    onSuccess: () => {
      toast.success('Route created successfully');
      queryClient.invalidateQueries(['routes']);
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['domains']);
      queryClient.invalidateQueries(['pending-changes']);
      setShowRouteModal(false);
      setPendingRoute(null);
      setRouteForm({ subdomain: '@', pathPrefix: '', type: 'HTTP' });
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create route');
    },
  });

  // Apply all pending changes mutation
  const applyAllChanges = useMutation({
    mutationFn: () => traefikApi.applyAll(),
    onSuccess: (response) => {
      const results = response.data.results || [];
      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;

      if (failCount === 0) {
        toast.success(`Configuration applied to ${successCount} instance(s)`);
      } else {
        toast.error(`Applied: ${successCount}, Failed: ${failCount}`);
      }

      queryClient.invalidateQueries(['pending-changes']);
      queryClient.invalidateQueries(['traefik-instances']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to apply changes');
    },
  });

  // Handle node drag end
  const onNodeDragStop = useCallback(
    async (event, node) => {
      const position = {
        positionX: node.position.x,
        positionY: node.position.y,
      };

      if (node.id === 'internet-main') {
        // Save Internet node position
        try {
          await canvasApi.updateInternetNode({ position: node.position });
        } catch (error) {
          console.error('Failed to save Internet node position:', error);
        }
      } else if (node.id.startsWith('service-group-')) {
        // Service groups are virtual - save position in canvas state
        try {
          await canvasApi.updateState({
            serviceGroups: {
              [node.id]: { position: node.position }
            }
          });
        } catch (error) {
          console.error('Failed to save service group position:', error);
        }
      } else if (node.id.startsWith('traefik-')) {
        const id = node.id.replace('traefik-', '');
        updateTraefikPosition.mutate({ id, position });
      } else if (node.id.startsWith('domain-')) {
        const id = node.id.replace('domain-', '');
        updateDomainPosition.mutate({ id, position });
      } else if (node.id.startsWith('service-')) {
        const id = node.id.replace('service-', '');
        updateServicePosition.mutate({ id, position });
      }
    },
    [updateTraefikPosition, updateDomainPosition, updateServicePosition]
  );

  // Handle connection (traefik -> domain assignment, domain -> service route)
  const handleConnect = useCallback(
    (params) => {
      // Internet → Traefik connections (entrypoint)
      if (params.source === 'internet-main' && params.target.startsWith('traefik-')) {
        const success = connectInternetToTraefik(params.target);
        if (success) {
          toast.success('Internet entrypoint connected');
        }
        return;
      }

      // Traefik → Domain connections trigger domain assignment
      if (
        params.source.startsWith('traefik-') &&
        params.target.startsWith('domain-')
      ) {
        const result = onConnect(params);
        if (result === 'created') {
          const traefikId = params.source.replace('traefik-', '');
          const domainId = params.target.replace('domain-', '');
          assignDomain.mutate({ domainId, traefikId });
        } else if (result === 'updated') {
          toast.success('Connection updated');
        }
      }
      // Domain → Service connections - open modal to create route
      else if (
        params.source.startsWith('domain-') &&
        params.target.startsWith('service-')
      ) {
        const result = onConnect(params);
        if (result === 'created') {
          const domainId = params.source.replace('domain-', '');
          const serviceId = params.target.replace('service-', '');

          // Find domain and service data from nodes
          const domainNode = nodes.find(n => n.id === params.source);
          const serviceNode = nodes.find(n => n.id === params.target);

          if (domainNode && serviceNode) {
            setPendingRoute({
              domainId,
              serviceId,
              domainName: domainNode.data.name,
              serviceName: serviceNode.data.name,
              serviceUrl: `${serviceNode.data.protocol || 'http'}://${serviceNode.data.host}:${serviceNode.data.port}`,
            });
            setShowRouteModal(true);
          }
        } else if (result === 'updated') {
          toast.success('Connection updated');
        }
      }
      // Traefik → Traefik connections (parent-child relationship)
      else if (
        params.source.startsWith('traefik-') &&
        params.target.startsWith('traefik-')
      ) {
        const result = onConnect(params);
        if (result === 'created') {
          // Source is parent, target is child
          const parentId = params.source.replace('traefik-', '');
          const childId = params.target.replace('traefik-', '');
          setTraefikParent.mutate({ childId, parentId });
        } else if (result === 'updated') {
          toast.success('Connection updated');
        }
      }
    },
    [assignDomain, onConnect, nodes, setTraefikParent, connectInternetToTraefik]
  );

  // Handle route creation from modal
  const handleCreateRoute = () => {
    if (!pendingRoute) return;

    const routeData = {
      name: `${routeForm.subdomain === '@' ? '' : routeForm.subdomain + '.'}${pendingRoute.domainName} → ${pendingRoute.serviceName}`,
      domainId: pendingRoute.domainId,
      serviceId: pendingRoute.serviceId,
      subdomain: routeForm.subdomain,
      pathPrefix: routeForm.type === 'HTTP' ? (routeForm.pathPrefix || null) : null,
      serviceUrl: pendingRoute.serviceUrl,
      serviceName: pendingRoute.serviceName,
      type: routeForm.type,
      tlsEnabled: routeForm.type === 'HTTP',
      certResolver: routeForm.type === 'HTTP' ? 'letsencrypt' : null,
    };

    createRoute.mutate(routeData);
  };

  // Handle node selection
  const onNodeClick = useCallback(
    (event, node) => {
      setSelectedNode(node);
    },
    [setSelectedNode]
  );

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
  }, [setSelectedNode]);


  // Refresh data
  const handleRefresh = () => {
    refetchInstances();
    refetchDomains();
    refetchServices();
    toast.success('Canvas refreshed');
  };

  // Get link for selected node
  const getNodeLink = (node) => {
    if (node.type === 'traefikNode') return `/traefik?id=${node.data.id}`;
    if (node.type === 'domainNode') return `/domains?id=${node.data.id}`;
    if (node.type === 'serviceNode') return `/services?id=${node.data.id}`;
    return '#';
  };

  // Filter nodes and edges based on showServices
  const filteredNodes = showServices
    ? nodes
    : nodes.filter((n) => n.type !== 'serviceNode');

  const filteredEdges = showServices
    ? edges
    : edges.filter(
        (e) =>
          !e.source.startsWith('service-') && !e.target.startsWith('service-')
      );

  // Table view
  if (viewMode === 'table') {
    return (
      <div className="h-screen w-full flex flex-col">
        {/* Header bar for table view */}
        <div className="flex items-center justify-between p-4 bg-gray-800 border-b border-gray-700">
          <h1 className="text-white font-semibold">Routes Table</h1>
          <div className="flex gap-2">
            {/* View Mode Toggle */}
            <div className="flex bg-gray-700 rounded-lg p-1">
              <button
                onClick={() => setViewMode('canvas')}
                className={`flex items-center px-3 py-1.5 rounded transition-colors ${
                  viewMode === 'canvas'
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
        connectionMode="loose"
        fitView
        className="bg-gray-900"
        defaultEdgeOptions={{
          type: 'smoothstep',
          animated: true,
        }}
      >
        <Background color="#374151" gap={20} size={1} />
        <Controls className="bg-gray-800 border-gray-700" />
        <MiniMap
          nodeColor={(node) => {
            if (node.type === 'internetNode') {
              return '#10b981'; // Emerald for Internet
            }
            if (node.type === 'traefikNode') {
              return node.data.role === 'MASTER' ? '#a855f7' : '#3b82f6';
            }
            if (node.type === 'wafNode') {
              return '#f59e0b'; // Amber for WAF
            }
            if (node.type === 'serviceNode') {
              return node.data.status === 'ONLINE' ? '#22c55e' : '#ef4444';
            }
            return '#22c55e';
          }}
          className="bg-gray-800 border-gray-700"
        />

        {/* Top Panel */}
        <Panel position="top-left" className="flex gap-2">
          <div className="bg-gray-800 rounded-lg border border-gray-700 p-2">
            <h1 className="text-white font-semibold px-2">Infrastructure Canvas</h1>
          </div>
        </Panel>

        <Panel position="top-right" className="flex gap-2">
          {/* View Mode Toggle */}
          <div className="flex bg-gray-800 rounded-lg border border-gray-700 p-1">
            <button
              onClick={() => setViewMode('canvas')}
              className={`flex items-center px-3 py-1.5 rounded transition-colors ${
                viewMode === 'canvas'
                  ? 'bg-primary-600 text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
              title="Canvas View"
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
              title="Table View"
            >
              <TableCellsIcon className="h-4 w-4 mr-1" />
              Table
            </button>
          </div>

          {/* Show/Hide Internet Toggle */}
          {viewMode === 'canvas' && (
            <button
              onClick={() => setShowInternet(!showInternet)}
              className={`flex items-center px-3 py-2 rounded-lg border transition-colors ${
                showInternet
                  ? 'bg-emerald-600/20 border-emerald-600/50 text-emerald-400'
                  : 'bg-gray-800 border-gray-700 text-gray-300 hover:text-white'
              }`}
              title={showInternet ? 'Hide Internet' : 'Show Internet'}
            >
              <GlobeAltIcon className="h-4 w-4 mr-1" />
              Internet
            </button>
          )}

          {/* Show/Hide Services Toggle */}
          {viewMode === 'canvas' && (
            <button
              onClick={() => setShowServices(!showServices)}
              className={`flex items-center px-3 py-2 rounded-lg border transition-colors ${
                showServices
                  ? 'bg-gray-800 border-gray-700 text-gray-300 hover:text-white'
                  : 'bg-orange-600/20 border-orange-600/50 text-orange-400'
              }`}
              title={showServices ? 'Hide Services' : 'Show Services'}
            >
              {showServices ? (
                <EyeIcon className="h-4 w-4 mr-1" />
              ) : (
                <EyeSlashIcon className="h-4 w-4 mr-1" />
              )}
              Services
            </button>
          )}

          {/* Pending Changes Indicator */}
          {pendingChanges?.count > 0 && (
            <button
              onClick={() => applyAllChanges.mutate()}
              disabled={applyAllChanges.isLoading}
              className="flex items-center gap-2 px-4 py-2 bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors text-white disabled:opacity-50"
              title={`${pendingChanges.count} instance(s) with pending changes`}
            >
              <ExclamationTriangleIcon className="h-5 w-5" />
              <span className="font-medium">
                {applyAllChanges.isLoading ? 'Applying...' : `Apply Changes (${pendingChanges.count})`}
              </span>
            </button>
          )}
          {pendingChanges?.count === 0 && (
            <div className="flex items-center gap-2 px-4 py-2 bg-green-600/20 rounded-lg border border-green-600/50 text-green-400">
              <CheckCircleIcon className="h-5 w-5" />
              <span className="text-sm">Config synced</span>
            </div>
          )}
          <button
            onClick={handleRefresh}
            className="p-2 bg-gray-800 rounded-lg border border-gray-700 hover:bg-gray-700 transition-colors"
          >
            <ArrowPathIcon className="h-5 w-5 text-gray-300" />
          </button>
          <div className="relative">
            <button
              onClick={() => setShowAddMenu(!showAddMenu)}
              className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
            >
              <PlusIcon className="h-5 w-5 mr-2" />
              Add
            </button>
            {showAddMenu && (
              <div className="absolute right-0 mt-2 w-48 bg-gray-800 rounded-lg border border-gray-700 shadow-xl z-50">
                <a
                  href="/traefik?add=true"
                  className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white rounded-t-lg"
                >
                  New Traefik Instance
                </a>
                <a
                  href="/domains?add=true"
                  className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white"
                >
                  New Domain
                </a>
                <a
                  href="/services?add=true"
                  className="block px-4 py-3 text-gray-300 hover:bg-gray-700 hover:text-white rounded-b-lg"
                >
                  New Service
                </a>
              </div>
            )}
          </div>
        </Panel>

        {/* Legend */}
        <Panel position="bottom-left">
          <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
            <h3 className="text-white text-sm font-semibold mb-3">Legend</h3>
            <div className="space-y-2 text-xs">
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-emerald-500 mr-2" />
                <span className="text-gray-300">Internet</span>
              </div>
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-purple-500 mr-2" />
                <span className="text-gray-300">Master Traefik</span>
              </div>
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-blue-500 mr-2" />
                <span className="text-gray-300">Dispatcher Traefik</span>
              </div>
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-amber-500 mr-2" />
                <span className="text-gray-300">WAF (ModSecurity)</span>
              </div>
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-green-500 mr-2" />
                <span className="text-gray-300">Domain</span>
              </div>
              <div className="flex items-center">
                <div className="w-4 h-4 rounded bg-orange-500 mr-2" />
                <span className="text-gray-300">Service</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-gray-700 space-y-2 text-xs">
              <p className="text-gray-400 font-medium">Connections</p>
              <div className="flex items-center">
                <div className="w-6 h-0.5 bg-emerald-500 mr-2" />
                <span className="text-gray-400">Internet → Traefik</span>
              </div>
              <div className="flex items-center">
                <div className="w-6 h-0.5 bg-cyan-500 mr-2" />
                <span className="text-gray-400">Traefik → Domain</span>
              </div>
              <div className="flex items-center">
                <div className="w-6 h-0.5 bg-orange-500 mr-2" />
                <span className="text-gray-400">Domain → Service</span>
              </div>
              <div className="flex items-center">
                <div className="w-6 h-0.5 bg-green-500 mr-2" />
                <span className="text-gray-400">Traefik → Traefik</span>
              </div>
              <div className="flex items-center">
                <div className="w-6 h-0.5 bg-amber-500 mr-2" />
                <span className="text-gray-400">WAF Connection</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-gray-700 text-xs space-y-1">
              <p className="text-gray-400">
                Drag from handles to connect
              </p>
              <p className="text-emerald-400/80">
                Click switches to toggle connections
              </p>
            </div>
          </div>
        </Panel>

        {/* Docker Routes Panel */}
        <Panel position="bottom-right" className="flex flex-col gap-2">
          <DockerRoutesPanel />

          {/* Selected Node Info */}
          {selectedNode && (
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 w-64">
              <h3 className="text-white font-semibold mb-2">
                {selectedNode.data.name || 'Internet'}
              </h3>
              <div className="space-y-1 text-sm text-gray-400">
                <p>Type: {selectedNode.type.replace('Node', '')}</p>
                {selectedNode.data.role && <p>Role: {selectedNode.data.role}</p>}
                {selectedNode.data.status && <p>Status: {selectedNode.data.status}</p>}
                {selectedNode.data.provider && (
                  <p>Provider: {selectedNode.data.provider}</p>
                )}
                {selectedNode.data.host && (
                  <p className="font-mono text-xs">
                    {selectedNode.data.protocol}://{selectedNode.data.host}:{selectedNode.data.port}
                  </p>
                )}
                {selectedNode.type === 'internetNode' && (
                  <p className="text-emerald-400 text-xs">External traffic entrypoint</p>
                )}
              </div>
              {selectedNode.type !== 'internetNode' && (
                <div className="mt-3 pt-3 border-t border-gray-700">
                  <a
                    href={getNodeLink(selectedNode)}
                    className="text-primary-400 hover:text-primary-300 text-sm"
                  >
                    View details →
                  </a>
                </div>
              )}
            </div>
          )}
        </Panel>
      </ReactFlow>

      {/* Route Creation Modal */}
      {showRouteModal && pendingRoute && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-md border border-gray-700">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-white">Create Route</h2>
              <button
                onClick={() => {
                  setShowRouteModal(false);
                  setPendingRoute(null);
                  setRouteForm({ subdomain: '@', pathPrefix: '', type: 'HTTP' });
                }}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="mb-4 p-3 bg-gray-700/50 rounded-lg">
              <p className="text-sm text-gray-300">
                <span className="text-green-400">{pendingRoute.domainName}</span>
                {' → '}
                <span className="text-orange-400">{pendingRoute.serviceName}</span>
              </p>
              <p className="text-xs text-gray-500 mt-1">{pendingRoute.serviceUrl}</p>
            </div>

            <div className="space-y-4">
              {/* Route Type Selector */}
              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  Route Type
                </label>
                <div className="flex gap-2">
                  {['HTTP', 'TCP', 'UDP'].map((type) => (
                    <button
                      key={type}
                      onClick={() => setRouteForm({ ...routeForm, type })}
                      className={`flex-1 px-4 py-2 rounded-lg border transition-colors ${
                        routeForm.type === type
                          ? 'bg-primary-600 border-primary-500 text-white'
                          : 'bg-gray-700 border-gray-600 text-gray-400 hover:border-gray-500'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {routeForm.type === 'HTTP' && 'Layer 7 routing with Host/Path rules'}
                  {routeForm.type === 'TCP' && 'Layer 4 TCP passthrough (SNI routing)'}
                  {routeForm.type === 'UDP' && 'Layer 4 UDP passthrough (e.g., TURN/STUN)'}
                </p>
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  {routeForm.type === 'UDP' ? 'Entry Point Name' : 'Subdomain'}
                </label>
                <input
                  type="text"
                  value={routeForm.subdomain}
                  onChange={(e) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
                  placeholder={routeForm.type === 'UDP' ? 'turn, stun, etc.' : '@ for root, or subdomain name'}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {routeForm.type === 'UDP'
                    ? 'Name of the UDP entry point (must be configured on the Traefik instance)'
                    : 'Use @ for root domain, or enter subdomain (e.g., api, www)'}
                </p>
              </div>

              {routeForm.type === 'HTTP' && (
                <div>
                  <label className="block text-sm text-gray-400 mb-1">
                    Path Prefix (optional)
                  </label>
                  <input
                    type="text"
                    value={routeForm.pathPrefix}
                    onChange={(e) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
                    placeholder="/api, /v1, etc."
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  />
                </div>
              )}

              <div className="p-3 bg-gray-900 rounded-lg">
                <p className="text-xs text-gray-400">Preview:</p>
                <p className="text-sm text-white font-mono mt-1">
                  {routeForm.type === 'UDP' ? (
                    <>
                      <span className="text-purple-400">[UDP]</span>{' '}
                      {routeForm.subdomain || 'entrypoint'}:{pendingRoute.serviceUrl?.split(':').pop() || '3478'}
                      {' → '}{pendingRoute.serviceUrl}
                    </>
                  ) : routeForm.type === 'TCP' ? (
                    <>
                      <span className="text-blue-400">[TCP]</span>{' '}
                      {routeForm.subdomain === '@' ? '' : routeForm.subdomain + '.'}
                      {pendingRoute.domainName}
                      {' → '}{pendingRoute.serviceUrl}
                    </>
                  ) : (
                    <>
                      {routeForm.subdomain === '@' ? '' : routeForm.subdomain + '.'}
                      {pendingRoute.domainName}
                      {routeForm.pathPrefix || '/'}
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowRouteModal(false);
                  setPendingRoute(null);
                  setRouteForm({ subdomain: '@', pathPrefix: '', type: 'HTTP' });
                }}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateRoute}
                disabled={createRoute.isLoading}
                className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50"
              >
                {createRoute.isLoading ? 'Creating...' : 'Create Route'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Wrap with ReactFlowProvider
import { ReactFlowProvider } from 'reactflow';

export function CanvasPage() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
