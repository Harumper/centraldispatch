// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { routeApi, domainApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import {
  PlusIcon,
  TrashIcon,
  GlobeAltIcon,
  PencilIcon,
  LockClosedIcon,
  LockOpenIcon,
  SignalIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/outline';
import type { Service, Domain, Route, RouteType } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';
import { defaultValues, fromRoute, toDetailRoutePayload } from '../../lib/serviceFormModel';
import type { RouteValues } from '../../lib/serviceFormModel';
import { validateGroups } from '../../lib/serviceFormSchema';
import { BTN_PRIMARY } from '../../lib/ui';

interface ServiceRoutesProps {
  service: Service;
  onRefresh: () => void;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

export default function ServiceRoutes({ service, onRefresh }: ServiceRoutesProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [showForm, setShowForm] = useState(false);
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [form, setForm] = useState<RouteValues>(() => defaultValues().route);
  const patch = (p: Partial<RouteValues>) => setForm(f => ({ ...f, ...p }));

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
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('common:errors.saveFailed'))),
  });

  const closeForm = () => { setShowForm(false); setEditingRoute(null); setForm(defaultValues().route); };

  const handleEdit = (route: Route) => {
    setForm(fromRoute(route));
    setEditingRoute(route);
    setShowForm(false);
  };

  const handleSave = () => {
    const res = validateGroups({ ...defaultValues(), route: form }, ['route', 'routeOptions']);
    if (!res.ok) {
      const [field, message] = Object.entries(res.errors)[0];
      toast.error(`${field}: ${message}`);
      return;
    }
    const domainName = domains?.find(d => d.id === form.domainId)?.name || '';
    if (editingRoute) {
      updateMut.mutate({ id: editingRoute.id, data: toDetailRoutePayload(form, { service, domainName }, 'update') });
    } else {
      createMut.mutate(toDetailRoutePayload(form, { service, domainName }, 'create'));
    }
  };

  const handleDelete = async (route: Route) => {
    const fullDomain = route.subdomain === '@' ? route.domain?.name : `${route.subdomain}.${route.domain?.name}`;
    if (await confirm({ title: t('services:routes.deleteRoute'), message: t('services:routes.deleteRouteDomainConfirm', { domain: fullDomain }), confirmLabel: t('common:delete'), variant: 'danger' })) {
      deleteMut.mutate(route.id);
    }
  };

  const isSaving = createMut.isPending || updateMut.isPending;
  const isHttp = form.type === 'HTTP';
  const toggles: Array<{ key: keyof RouteValues; label: string; color: string; help?: string }> = [
    { key: 'tlsEnabled', label: t('services:routes.tls'), color: 'green' },
    { key: 'enabled', label: t('common:enabled'), color: 'primary' },
    ...(isHttp ? [
      { key: 'websocket' as const, label: t('services:routes.websocket'), color: 'primary' },
      { key: 'stripPrefix' as const, label: t('services:routes.stripPrefix'), color: 'primary' },
      { key: 'passHostHeader' as const, label: t('services:routes.passHostHeader'), color: 'primary', help: t('services:routes.passHostHeaderHelp') },
      { key: 'brandAllErrors' as const, label: t('services:routes.brandAllErrors'), color: 'primary', help: t('services:routes.brandAllErrorsHelp') },
    ] : []),
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('services:routes.title')}</h2>
          <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{service.routes?.length || 0}</span>
        </div>
        <button onClick={() => { setEditingRoute(null); setForm(defaultValues().route); setShowForm(true); }}
          className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors" title={t('services:routes.addRoute')}>
          <PlusIcon className="h-5 w-5" />
        </button>
      </div>

      {(showForm || editingRoute) && (
        <div className="p-4 bg-surface-tertiary rounded-lg border border-border-secondary mb-6 space-y-4">
          <h4 className="text-content-primary font-medium">{editingRoute ? t('services:routes.editRoute') : t('services:routes.newRoute')}</h4>
          <div>
            <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.domain')}</label>
            <select value={form.domainId} onChange={e => patch({ domainId: e.target.value })} className={inputClass}>
              <option value="">{t('services:routes.selectDomain')}</option>
              {domains?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.subdomain')}</label>
              <input type="text" value={form.subdomain} onChange={e => patch({ subdomain: e.target.value })}
                placeholder={t('services:routes.subdomainPlaceholder')} className={inputClass} />
            </div>
            <div>
              <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.routeType')}</label>
              <select value={form.type} onChange={e => patch({ type: e.target.value as RouteType })} className={inputClass}>
                <option value="HTTP">HTTP</option><option value="TCP">TCP</option><option value="UDP">UDP</option>
              </select>
            </div>
            {isHttp && (
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:routes.pathPrefix')}</label>
                <input type="text" value={form.pathPrefix} onChange={e => patch({ pathPrefix: e.target.value })}
                  placeholder="/api" className={inputClass} />
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4">
            {toggles.map(({ key, label, color, help }) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer" title={help}>
                <input type="checkbox" checked={form[key] as boolean}
                  onChange={e => patch({ [key]: e.target.checked })}
                  className={`rounded bg-surface-tertiary border-border-secondary text-${color}-500`} />
                <span className="text-sm text-content-secondary">{label}</span>
              </label>
            ))}
          </div>
          {isHttp && form.brandAllErrors && (
            <p role="note" className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2" data-testid="brand-all-errors-warning">{t('services:routes.brandAllErrorsWarning')}</p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={closeForm} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={!form.domainId || isSaving}
              className={BTN_PRIMARY}>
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
