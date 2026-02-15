import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { routeApi, domainApi } from '../../services/api';
import {
  PlusIcon,
  GlobeAltIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import { RouteForm, RouteItem } from './RouteEditModal';
import type { DrawerRouteFormData } from './RouteEditModal';
import type { Service, Domain, Route } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';

interface RoutesSectionProps {
  service: Service;
  isOpen: boolean;
  onToggle: () => void;
  onRefresh?: () => void;
}

const DEFAULT_ROUTE_FORM: DrawerRouteFormData = {
  domainId: '',
  subdomain: '@',
  pathPrefix: '',
  type: 'HTTP',
  serviceUrl: '',
  enabled: true,
  tlsEnabled: true,
  websocket: false,
  stripPrefix: false,
  wafEnabled: false,
  wafMode: 'BLOCK',
  wafLevel: 'MEDIUM',
};

export default function RoutesSection({ service, isOpen, onToggle, onRefresh }: RoutesSectionProps) {
  const queryClient = useQueryClient();
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [showAddRoute, setShowAddRoute] = useState<boolean>(false);
  const [routeForm, setRouteForm] = useState<DrawerRouteFormData>({ ...DEFAULT_ROUTE_FORM });

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
    enabled: isOpen,
  });

  const resetRouteForm = (): void => { setRouteForm({ ...DEFAULT_ROUTE_FORM }); };

  const createRouteMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onSuccess: () => {
      toast.success('Route created');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      setShowAddRoute(false);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to create route');
    },
  });

  const updateRouteMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => routeApi.updateRoute(id, data),
    onSuccess: () => {
      toast.success('Route updated');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      setEditingRoute(null);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  const deleteRouteMutation = useMutation({
    mutationFn: (id: string) => routeApi.deleteRoute(id),
    onSuccess: () => {
      toast.success('Route deleted');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to delete route');
    },
  });

  const toggleRouteMutation = useMutation({
    mutationFn: (id: string) => routeApi.toggleRoute(id),
    onSuccess: () => {
      toast.success('Route toggled');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      onRefresh?.();
    },
  });

  const getDefaultServiceUrl = (): string => {
    if (service.loadBalancer) return service.backends?.[0]?.url || '';
    return `${service.protocol}://${service.host}:${service.port}`;
  };

  const handleAddRoute = (): void => {
    resetRouteForm();
    setRouteForm(prev => ({ ...prev, serviceUrl: getDefaultServiceUrl() }));
    setEditingRoute(null);
    setShowAddRoute(true);
  };

  const handleEditRoute = (route: Route): void => {
    setRouteForm({
      domainId: route.domainId || '',
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      serviceUrl: route.serviceUrl || '',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
      wafEnabled: route.wafEnabled || false,
      wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
    setShowAddRoute(false);
  };

  const handleSaveRoute = (): void => {
    const serviceUrl = getDefaultServiceUrl();
    const data: Record<string, unknown> = {
      ...routeForm,
      serviceUrl: routeForm.serviceUrl || serviceUrl,
      serviceName: service.name,
      serviceId: service.id,
    };
    if (editingRoute) {
      updateRouteMutation.mutate({ id: editingRoute.id, data });
    } else {
      const domainName = domains?.find(d => d.id === routeForm.domainId)?.name || '';
      data.name = `${routeForm.subdomain === '@' ? '' : routeForm.subdomain + '.'}${domainName} -> ${service.name}`;
      createRouteMutation.mutate(data);
    }
  };

  const handleCancelRouteForm = (): void => {
    setShowAddRoute(false);
    setEditingRoute(null);
    resetRouteForm();
  };

  return (
    <div className="border-b border-gray-700">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-4 hover:bg-gray-750">
        <div className="flex items-center gap-2">
          {isOpen ? <ChevronDownIcon className="h-4 w-4 text-gray-400" /> : <ChevronRightIcon className="h-4 w-4 text-gray-400" />}
          <GlobeAltIcon className="h-4 w-4 text-cyan-400" />
          <span className="text-white font-medium">Routes</span>
          <span className="text-xs text-gray-500">({service.routes?.length || 0})</span>
        </div>
        <button
          onClick={(e: React.MouseEvent) => { e.stopPropagation(); handleAddRoute(); if (!isOpen) onToggle(); }}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded" title="Add route">
          <PlusIcon className="h-4 w-4" />
        </button>
      </button>

      {isOpen && (
        <div className="p-4 pt-0 space-y-3">
          {(showAddRoute || editingRoute) && (
            <RouteForm
              routeForm={routeForm} setRouteForm={setRouteForm} domains={domains}
              editingRoute={editingRoute} onSave={handleSaveRoute} onCancel={handleCancelRouteForm}
              isSaving={createRouteMutation.isPending || updateRouteMutation.isPending}
            />
          )}
          {service.routes && service.routes.length > 0 ? (
            service.routes.map((route) => (
              <RouteItem key={route.id} route={route}
                onToggle={() => toggleRouteMutation.mutate(route.id)}
                onEdit={() => handleEditRoute(route)}
                onDelete={() => { if (confirm('Supprimer cette route ?')) deleteRouteMutation.mutate(route.id); }}
              />
            ))
          ) : !showAddRoute && (
            <div className="text-center py-6">
              <GlobeAltIcon className="h-8 w-8 text-gray-600 mx-auto mb-2" />
              <p className="text-gray-500 text-sm">Aucune route</p>
              <button onClick={handleAddRoute} className="mt-2 text-primary-400 hover:text-primary-300 text-sm">
                Ajouter une route
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
