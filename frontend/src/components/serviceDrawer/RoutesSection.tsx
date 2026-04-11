import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { routeApi, domainApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import {
  PlusIcon,
  GlobeAltIcon,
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
  domainId: '', subdomain: '@', pathPrefix: '', type: 'HTTP',
  enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
  wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
};

export default function RoutesSection({ service, isOpen, onToggle, onRefresh }: RoutesSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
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
      toast.success(t('services:routes.routeCreated'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      setShowAddRoute(false);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('common:errors.saveFailed'));
    },
  });

  const updateRouteMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => routeApi.updateRoute(id, data),
    onSuccess: () => {
      toast.success(t('services:routes.routeUpdated'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      setEditingRoute(null);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('common:errors.saveFailed'));
    },
  });

  const deleteRouteMutation = useMutation({
    mutationFn: (id: string) => routeApi.deleteRoute(id),
    onSuccess: () => {
      toast.success(t('services:routes.routeDeleted'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('common:errors.deleteFailed'));
    },
  });

  const toggleRouteMutation = useMutation({
    mutationFn: (id: string) => routeApi.toggleRoute(id),
    onSuccess: () => {
      toast.success(t('services:routes.routeToggled'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      onRefresh?.();
    },
  });

  const getDefaultServiceUrl = (): string => {
    const j = service.backends?.[0];
    if (j) return `${j.protocol}://${j.backend?.host || '?'}:${j.port}`;
    if (service.loadBalancer) return '';
    return `${service.protocol}://${service.host}:${service.port}`;
  };

  const handleAddRoute = (): void => {
    resetRouteForm();
    setEditingRoute(null);
    setShowAddRoute(true);
  };

  const handleEditRoute = (route: Route): void => {
    setRouteForm({
      domainId: route.domainId || '', subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '', type: route.type || 'HTTP',
      enabled: route.enabled !== false, tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false, stripPrefix: route.stripPrefix || false,
      wafEnabled: route.wafEnabled || false, wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
    setShowAddRoute(false);
  };

  const handleSaveRoute = (): void => {
    const data: Record<string, unknown> = {
      ...routeForm, serviceUrl: getDefaultServiceUrl(),
      serviceName: service.name, serviceId: service.id,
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
    <div className="border-b border-border">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-2">
          <GlobeAltIcon className="h-4 w-4 text-cyan-400" />
          <span className="text-content-primary font-medium">{t('services:routes.title')}</span>
          <span className="text-xs text-content-muted">({service.routes?.length || 0})</span>
        </div>
        <button onClick={handleAddRoute}
          className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded" title={t('services:routes.addRoute')}>
          <PlusIcon className="h-4 w-4" />
        </button>
      </div>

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
                onDelete={async () => { if (await confirm({ title: t('services:routes.deleteRoute'), message: t('services:routes.deleteRouteConfirm'), confirmLabel: t('common:delete'), variant: 'danger' })) deleteRouteMutation.mutate(route.id); }}
              />
            ))
          ) : !showAddRoute && (
            <div className="text-center py-6">
              <GlobeAltIcon className="h-8 w-8 text-content-muted mx-auto mb-2" />
              <p className="text-content-muted text-sm">{t('services:routes.noRoutes')}</p>
              <button onClick={handleAddRoute} className="mt-2 text-primary-400 hover:text-primary-300 text-sm">
                {t('services:routes.addARoute')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
