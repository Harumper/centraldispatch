// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Connection } from 'reactflow';
import toast from 'react-hot-toast';
import { useCanvasStore } from '../../stores/canvasStore';
import { useAuthStore } from '../../stores/authStore';
import { traefikApi, domainApi, canvasApi } from '../../services/api';
import type { TraefikInstance, Domain, Service } from '../../types/models';
import { canvasInstancesQuery, canvasDomainsQuery, canvasServicesQuery } from './canvasQueries';
import type { CertManagerNodeData } from '../../stores/canvasCertManagerNode';

interface AxiosErrorLike {
  response?: { data?: { error?: string } };
}


/** Encapsulates all canvas data fetching, mutations, side-effects, and event handlers. */
export function useCanvasData(showInternet: boolean, selectedDomain: string, certManager: CertManagerNodeData | null = null) {
  const queryClient = useQueryClient();
  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    loadFromApi,
    connectInternetToTraefik,
  } = useCanvasStore();

  // --- Data fetching ---

  // Lot 2: live state — refetched every minute (see canvasQueries.ts).
  const { data: instances, refetch: refetchInstances } = useQuery<TraefikInstance[]>(canvasInstancesQuery);
  const { data: domains, refetch: refetchDomains } = useQuery<Domain[]>(canvasDomainsQuery);
  const { data: services, refetch: refetchServices } = useQuery<Service[]>(canvasServicesQuery);

  // Fleet-wide state (pending changes, saved layout) is admin data: a client account never asks for it.
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const { data: pendingChanges } = useQuery({
    queryKey: ['pending-changes'],
    queryFn: () => traefikApi.getPendingChanges().then((res) => res.data as { count: number }),
    refetchInterval: 10000,
    enabled: !client,
  });

  const { data: canvasState, isLoading: canvasStateLoading } = useQuery({
    queryKey: ['canvas-state'],
    queryFn: () => canvasApi.getState().then((res) => res.data as Record<string, unknown>),
    enabled: !client,
  });

  // --- Side effects: load data into canvas store ---

  useEffect(() => {
    if (instances && domains && !canvasStateLoading) {
      loadFromApi(instances, domains, services || [], canvasState, selectedDomain, showInternet, certManager);
    }
  }, [instances, domains, services, canvasState, canvasStateLoading, loadFromApi, selectedDomain, showInternet, certManager]);

  // --- Mutations ---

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
    onNodesChange,
    onEdgesChange,
    // Fetched data
    domains,
    pendingChanges,
    // Mutations
    applyAllChanges,
    // Handlers
    handleConnect,
    handleRefresh,
  };
}
