import { useCallback, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Node, Connection } from 'reactflow';
import toast from 'react-hot-toast';
import { useCanvasStore } from '../../stores/canvasStore';
import { traefikApi, domainApi, serviceApi, canvasApi } from '../../services/api';
import type { TraefikInstance, Domain, Service } from '../../types/models';

interface AxiosErrorLike {
  response?: { data?: { error?: string } };
}

interface PositionPayload {
  id: string;
  position: { positionX: number; positionY: number };
}

/** Encapsulates all canvas data fetching, mutations, side-effects, and event handlers. */
export function useCanvasData(showInternet: boolean) {
  const queryClient = useQueryClient();
  const {
    nodes,
    edges,
    selectedNode,
    setSelectedNode,
    onNodesChange,
    onEdgesChange,
    onConnect,
    loadFromApi,
    addInternetNode,
    removeInternetNode,
    connectInternetToTraefik,
  } = useCanvasStore();

  // --- Data fetching ---

  const { data: instances, refetch: refetchInstances } = useQuery({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data as TraefikInstance[]),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: domains, refetch: refetchDomains } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data as Domain[]),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: services, refetch: refetchServices } = useQuery({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices().then((res) => res.data as Service[]),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: pendingChanges } = useQuery({
    queryKey: ['pending-changes'],
    queryFn: () => traefikApi.getPendingChanges().then((res) => res.data as { count: number }),
    refetchInterval: 10000,
  });

  const { data: canvasState, isLoading: canvasStateLoading } = useQuery({
    queryKey: ['canvas-state'],
    queryFn: () => canvasApi.getState().then((res) => res.data as Record<string, unknown>),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  // --- Side effects: load data into canvas store ---

  useEffect(() => {
    if (instances && domains && !canvasStateLoading) {
      loadFromApi(instances, domains, services || [], canvasState);
    }
  }, [instances, domains, services, canvasState, canvasStateLoading, loadFromApi]);

  // Apply persisted connection states to edges
  useEffect(() => {
    const connections = (canvasState as Record<string, unknown> | undefined)?.connections as
      | Record<string, { enabled: boolean }>
      | undefined;
    if (connections && edges.length > 0) {
      const { setEdges } = useCanvasStore.getState();
      setEdges(
        edges.map((edge) => {
          const savedState = connections[edge.id];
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(canvasState as Record<string, unknown> | undefined)?.connections]);

  // Manage Internet node visibility
  useEffect(() => {
    const hasInternetNode = nodes.some((n) => n.type === 'internetNode');
    if (showInternet && !hasInternetNode && instances && instances.length > 0) {
      const traefikNodes = nodes.filter((n) => n.type === 'traefikNode');
      if (traefikNodes.length > 0) {
        const internetNodeState = (canvasState as Record<string, unknown> | undefined)
          ?.internetNode as { position: { x: number; y: number } } | undefined;
        let position: { x: number; y: number };
        if (internetNodeState?.position) {
          position = internetNodeState.position;
        } else {
          const minY = Math.min(...traefikNodes.map((n) => n.position.y));
          const avgX =
            traefikNodes.reduce((sum, n) => sum + n.position.x, 0) / traefikNodes.length;
          position = { x: avgX, y: minY - 150 };
        }
        addInternetNode(position);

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

  // --- Mutations ---

  const updateTraefikPosition = useMutation({
    mutationFn: ({ id, position }: PositionPayload) =>
      traefikApi.updatePosition(id, { x: position.positionX, y: position.positionY }),
  });

  const updateDomainPosition = useMutation({
    mutationFn: ({ id, position }: PositionPayload) =>
      domainApi.updatePosition(id, { x: position.positionX, y: position.positionY }),
  });

  const updateServicePosition = useMutation({
    mutationFn: ({ id, position }: PositionPayload) =>
      serviceApi.updatePosition(id, { x: position.positionX, y: position.positionY }),
  });

  const assignDomain = useMutation({
    mutationFn: ({ domainId, traefikId }: { domainId: string; traefikId: string }) =>
      domainApi.assignToTraefik(domainId, traefikId),
    onSuccess: () => {
      toast.success('Domain assigned successfully');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      queryClient.invalidateQueries({ queryKey: ['pending-changes'] });
    },
    onError: (error: unknown) => {
      toast.error((error as AxiosErrorLike)?.response?.data?.error || 'Failed to assign domain');
    },
  });

  const setTraefikParent = useMutation({
    mutationFn: ({ childId, parentId }: { childId: string; parentId: string }) =>
      traefikApi.setParent(childId, parentId),
    onSuccess: () => {
      toast.success('Traefik hierarchy updated');
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      queryClient.invalidateQueries({ queryKey: ['pending-changes'] });
    },
    onError: (error: unknown) => {
      toast.error((error as AxiosErrorLike)?.response?.data?.error || 'Failed to set parent');
    },
  });

  interface ApplyAllResponse {
    data: {
      results: Array<{ success: boolean }>;
    };
  }

  const applyAllChanges = useMutation<ApplyAllResponse, Error, void>({
    mutationFn: () => traefikApi.applyAll() as Promise<ApplyAllResponse>,
    onSuccess: (response) => {
      const results = response.data.results || [];
      const successCount = results.filter((r) => r.success).length;
      const failCount = results.filter((r) => !r.success).length;
      if (failCount === 0) {
        toast.success(`Configuration applied to ${successCount} instance(s)`);
      } else {
        toast.error(`Applied: ${successCount}, Failed: ${failCount}`);
      }
      queryClient.invalidateQueries({ queryKey: ['pending-changes'] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (error: unknown) => {
      toast.error((error as AxiosErrorLike)?.response?.data?.error || 'Failed to apply changes');
    },
  });

  // --- Event handlers ---

  const onNodeDragStop = useCallback(
    async (_event: React.MouseEvent, node: Node) => {
      const position = { positionX: node.position.x, positionY: node.position.y };

      if (node.id === 'internet-main') {
        try {
          await canvasApi.updateInternetNode({ position: node.position });
        } catch (error) {
          console.error('[Canvas] Failed to save Internet node position:', error);
        }
      } else if (node.id.startsWith('service-group-')) {
        try {
          await canvasApi.updateState({
            serviceGroups: { [node.id]: { position: node.position } },
          });
          queryClient.invalidateQueries({ queryKey: ['canvas-state'] });
        } catch (error) {
          console.error('[Canvas] Failed to save service group position:', error);
        }
      } else if (node.id.startsWith('traefik-')) {
        updateTraefikPosition.mutate({ id: node.id.replace('traefik-', ''), position });
      } else if (node.id.startsWith('domain-')) {
        updateDomainPosition.mutate({ id: node.id.replace('domain-', ''), position });
      } else if (node.id.startsWith('service-')) {
        updateServicePosition.mutate({ id: node.id.replace('service-', ''), position });
      }
    },
    [updateTraefikPosition, updateDomainPosition, updateServicePosition, queryClient]
  );

  const handleConnect = useCallback(
    (params: Connection) => {
      if (params.source === 'internet-main' && params.target?.startsWith('traefik-')) {
        const success = connectInternetToTraefik(params.target);
        if (success) toast.success('Internet entrypoint connected');
        return;
      }

      if (params.source?.startsWith('traefik-') && params.target?.startsWith('domain-')) {
        const result = onConnect(params);
        if (result === 'created') {
          assignDomain.mutate({
            domainId: params.target.replace('domain-', ''),
            traefikId: params.source.replace('traefik-', ''),
          });
        } else if (result === 'updated') {
          toast.success('Connection updated');
        }
      } else if (params.source?.startsWith('domain-') && params.target?.startsWith('service-')) {
        toast.error('Pour connecter un service a un domaine, utilisez la page Services');
      } else if (params.source?.startsWith('traefik-') && params.target?.startsWith('traefik-')) {
        const result = onConnect(params);
        if (result === 'created') {
          setTraefikParent.mutate({
            childId: params.target.replace('traefik-', ''),
            parentId: params.source.replace('traefik-', ''),
          });
        } else if (result === 'updated') {
          toast.success('Connection updated');
        }
      }
    },
    [assignDomain, onConnect, setTraefikParent, connectInternetToTraefik]
  );

  const onNodeClick = useCallback(
    (_event: React.MouseEvent, node: Node) => setSelectedNode(node),
    [setSelectedNode]
  );

  const onPaneClick = useCallback(() => setSelectedNode(null), [setSelectedNode]);

  const handleRefresh = useCallback(() => {
    refetchInstances();
    refetchDomains();
    refetchServices();
    toast.success('Canvas refreshed');
  }, [refetchInstances, refetchDomains, refetchServices]);

  return {
    // Store state
    nodes,
    edges,
    selectedNode,
    onNodesChange,
    onEdgesChange,
    // Fetched data
    domains,
    services,
    pendingChanges,
    // Mutations
    applyAllChanges,
    // Handlers
    onNodeDragStop,
    handleConnect,
    onNodeClick,
    onPaneClick,
    handleRefresh,
  };
}
