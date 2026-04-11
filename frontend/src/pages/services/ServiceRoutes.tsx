import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { routeApi, domainApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import {
  PlusIcon,
  TrashIcon,
  GlobeAltIcon,
  PencilIcon,
  LockClosedIcon,
  LockOpenIcon,
  ShieldExclamationIcon,
  SignalIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/outline';
import type { Service, Domain, Route, RouteType, WafMode, WafLevel } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';

interface ServiceRoutesProps {
  service: Service;
  onRefresh: () => void;
}

interface RouteFormData {
  domainId: string;
  subdomain: string;
  pathPrefix: string;
  type: RouteType;
  enabled: boolean;
  tlsEnabled: boolean;
  websocket: boolean;
  stripPrefix: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

const DEFAULT_FORM: RouteFormData = {
  domainId: '', subdomain: '@', pathPrefix: '', type: 'HTTP',
  enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
  wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
};

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

import { primaryBackendUrl } from '../../lib/backendDisplay';

function getServiceUrl(service: Service): string {
  if (service.loadBalancer && (!service.backends || service.backends.length === 0)) return '';
  return primaryBackendUrl(service);
}

export default function ServiceRoutes({ service, onRefresh }: ServiceRoutesProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [showForm, setShowForm] = useState(false);
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [form, setForm] = useState<RouteFormData>({ ...DEFAULT_FORM });

  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => r.data),
    enabled: showForm || !!editingRoute,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['service', service.id] });
    queryClient.invalidateQueries({ queryKey: ['services'] });
    queryClient.invalidateQueries({ queryKey: ['routes'] });
    onRefresh();
  };

  const createMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => routeApi.createRoute(data),
    onSuccess: () => { toast.success(t('services:routes.routeCreated')); closeForm(); invalidate(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('common:errors.saveFailed')),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => routeApi.updateRoute(id, data),
    onSuccess: () => { toast.success(t('services:routes.routeUpdated')); closeForm(); invalidate(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('common:errors.saveFailed')),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => routeApi.deleteRoute(id),
    onSuccess: () => { toast.success(t('services:routes.routeDeleted')); invalidate(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('common:errors.deleteFailed')),
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => routeApi.toggleRoute(id),
    onSuccess: () => { toast.success(t('services:routes.routeToggled')); invalidate(); },
  });

  const closeForm = () => { setShowForm(false); setEditingRoute(null); setForm({ ...DEFAULT_FORM }); };

  const handleEdit = (route: Route) => {
    setForm({
      domainId: route.domainId, subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
      type: route.type, enabled: route.enabled, tlsEnabled: route.tlsEnabled,
      websocket: route.websocket, stripPrefix: route.stripPrefix,
      wafEnabled: route.wafEnabled, wafMode: route.wafMode, wafLevel: route.wafLevel,
    });
    setEditingRoute(route);
    setShowForm(false);
  };

  const handleSave = () => {
    const data: Record<string, unknown> = {
      ...form, serviceUrl: getServiceUrl(service), serviceName: service.name, serviceId: service.id,
    };
    if (editingRoute) {
      updateMut.mutate({ id: editingRoute.id, data });
    } else {
      const domainName = domains?.find(d => d.id === form.domainId)?.name || '';
      data.name = `${form.subdomain === '@' ? '' : form.subdomain + '.'}${domainName} -> ${service.name}`;
      createMut.mutate(data);
    }
  };

  const handleDelete = async (route: Route) => {
    const fullDomain = route.subdomain === '@' ? route.domain?.name : `${route.subdomain}.${route.domain?.name}`;
    if (await confirm({ title: t('services:routes.deleteRoute'), message: t('services:routes.deleteRouteDomainConfirm', { domain: fullDomain }), confirmLabel: t('common:delete'), variant: 'danger' })) {
      deleteMut.mutate(route.id);
    }
  };

  const isSaving = createMut.isPending || updateMut.isPending;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('services:routes.title')}</h2>
          <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{service.routes?.length || 0}</span>
        </div>
        <button onClick={() => { setEditingRoute(null); setForm({ ...DEFAULT_FORM }); setShowForm(true); }}
          className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors" title={t('services:routes.addRoute')}>
          <PlusIcon className="h-5 w-5" />
        </button>
      </div>

      {(showForm || editingRoute) && (
        <div className="p-4 bg-surface-tertiary rounded-lg border border-border-secondary mb-6 space-y-4">
          <h4 className="text-content-primary font-medium">{editingRoute ? t('services:routes.editRoute') : t('services:routes.newRoute')}</h4>
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.domain')}</label>
            <select value={form.domainId} disabled={!!editingRoute}
              onChange={e => setForm({ ...form, domainId: e.target.value })} className={inputClass + ' disabled:opacity-50'}>
              <option value="">{t('services:routes.selectDomain')}</option>
              {domains?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.subdomain')}</label>
              <input type="text" value={form.subdomain} onChange={e => setForm({ ...form, subdomain: e.target.value })}
                placeholder={t('services:routes.subdomainPlaceholder')} className={inputClass} />
            </div>
            <div>
              <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.routeType')}</label>
              <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value as RouteType })} className={inputClass}>
                <option value="HTTP">HTTP</option><option value="TCP">TCP</option><option value="UDP">UDP</option>
              </select>
            </div>
            {form.type === 'HTTP' && (
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.pathPrefix')}</label>
                <input type="text" value={form.pathPrefix} onChange={e => setForm({ ...form, pathPrefix: e.target.value })}
                  placeholder="/api" className={inputClass} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4">
            {[
              { key: 'tlsEnabled', label: t('services:routes.tls'), color: 'green' },
              { key: 'enabled', label: t('common:enabled'), color: 'primary' },
              ...(form.type === 'HTTP' ? [
                { key: 'websocket', label: t('services:routes.websocket'), color: 'primary' },
                { key: 'wafEnabled', label: t('services:routes.waf'), color: 'amber' },
              ] : []),
            ].map(({ key, label, color }) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form[key as keyof RouteFormData] as boolean}
                  onChange={e => setForm({ ...form, [key]: e.target.checked })}
                  className={`rounded bg-surface-tertiary border-border-secondary text-${color}-500`} />
                <span className="text-sm text-content-secondary">{label}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={closeForm} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={!form.domainId || isSaving}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
              {isSaving ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>
      )}

      {service.routes && service.routes.length > 0 ? (
        <div className="space-y-3">
          {service.routes.map(route => {
            const fullDomain = route.subdomain === '@' ? route.domain?.name : `${route.subdomain}.${route.domain?.name}`;
            return (
              <div key={route.id} className={`p-4 bg-surface-tertiary rounded-lg flex items-center justify-between ${!route.enabled ? 'opacity-50' : ''}`}>
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <GlobeAltIcon className="h-4 w-4 text-cyan-400" />
                    <span className="text-base font-mono text-content-primary">{fullDomain}</span>
                    {route.pathPrefix && <span className="text-sm font-mono text-content-muted">{route.pathPrefix}</span>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className={`text-xs px-2 py-0.5 rounded ${route.type === 'TCP' ? 'bg-blue-500/20 text-blue-300' : route.type === 'UDP' ? 'bg-amber-500/20 text-amber-300' : 'bg-cyan-500/20 text-cyan-300'}`}>{route.type}</span>
                    {route.tlsEnabled ? (
                      <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300"><LockClosedIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.tls')}</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded bg-gray-500/20 text-gray-400"><LockOpenIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.noTls')}</span>
                    )}
                    {route.wafEnabled && <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300"><ShieldExclamationIcon className="h-3 w-3 inline mr-0.5" />{t('services:routes.waf')}</span>}
                    {route.websocket && <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">WS</span>}
                    {!route.enabled && <span className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300">{t('common:disabled')}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleMut.mutate(route.id)} className={`p-2 rounded-lg hover:bg-surface-tertiary ${route.enabled ? 'text-green-400' : 'text-gray-500'}`}>
                    {route.enabled ? <SignalIcon className="h-4 w-4" /> : <SignalSlashIcon className="h-4 w-4" />}
                  </button>
                  <button onClick={() => handleEdit(route)} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg">
                    <PencilIcon className="h-4 w-4" />
                  </button>
                  <button onClick={() => handleDelete(route)} className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-lg">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : !showForm && (
        <div className="text-center py-8">
          <GlobeAltIcon className="h-10 w-10 text-content-muted mx-auto mb-2" />
          <p className="text-content-muted">{t('services:routes.noRoutes')}</p>
          <button onClick={() => setShowForm(true)} className="mt-2 text-primary-400 hover:text-primary-300 text-sm">
            {t('services:routes.addARoute')}
          </button>
        </div>
      )}
    </div>
  );
}
