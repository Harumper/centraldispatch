// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import {
  PencilIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceBackend } from '../../types/models';
import type { AxiosError } from 'axios';
import BackendInput from '../../components/BackendInput';
import { useServiceForm } from '../../hooks/useServiceForm';
import { defaultValues, emptyBackendRow, fromService, isHealthCheckEnabled, toUpdatePayload } from '../../lib/serviceFormModel';
import type { BackendRow } from '../../lib/serviceFormModel';
import { junctionUrl } from '../../lib/backendDisplay';
import { BTN_PRIMARY } from '../../lib/ui';
import BackendTlsProbePanel from './BackendTlsProbePanel';

interface BackendsSectionProps {
  service: Service;
  onRefresh: () => void;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
const rowInput = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/**
 * Backends tab: the junction rows AND the Traefik health check that probes
 * them (the only place it is edited; enabled iff the path is non-empty).
 */
export default function BackendsSection({ service, onRefresh }: BackendsSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const { values, setValues, setService, validate } = useServiceForm(null, {
    initial: { ...defaultValues(), service: fromService(service) },
  });
  const form = values.service;

  const updateMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.updateService(service.id, data),
    onSuccess: () => {
      toast.success(t('services:drawer.backendsUpdated'));
      queryClient.invalidateQueries({ queryKey: ['service', service.id] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['backends'] });
      queryClient.invalidateQueries({ queryKey: ['backend'] });
      setIsEditing(false);
      onRefresh();
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('common:errors.saveFailed')),
  });

  const startEdit = () => {
    setValues(v => ({ ...v, service: fromService(service) }));
    setIsEditing(true);
  };

  const updateRow = (index: number, patch: Partial<BackendRow>) => {
    const next = [...form.backends];
    next[index] = { ...next[index], ...patch };
    setService({ backends: next });
  };

  const handleSave = () => {
    const res = validate(['backends', 'healthCheck']);
    if (!res.ok) {
      const [field, message] = Object.entries(res.errors)[0];
      toast.error(`${field}: ${message}`);
      return;
    }
    updateMut.mutate(toUpdatePayload('backends', form));
  };

  const backendCount = service.backends?.length || 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('services:backends.title')}</h2>
          <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{backendCount}</span>
          {service.lbStrategy && (
            <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
              {service.lbStrategy.toLowerCase().replace('_', ' ')}
            </span>
          )}
        </div>
        {!isEditing && (
          <button onClick={startEdit} aria-label={t('common:edit')} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-3">
          {form.backends.map((d, i) => (
            <div key={i} className="grid grid-cols-[1fr_100px_120px_60px_40px] gap-2 items-center">
              <BackendInput
                value={{ backendId: d.backendId, host: d.host, ephemeral: d.ephemeral }}
                onChange={(v) => updateRow(i, v)}
              />
              <input
                type="number" min={1} max={65535} value={d.port}
                onChange={(e) => updateRow(i, { port: parseInt(e.target.value) || 0 })}
                placeholder="Port"
                className={rowInput}
              />
              <select value={d.protocol} onChange={(e) => updateRow(i, { protocol: e.target.value })} className={rowInput}>
                <option value="http">http</option>
                <option value="https">https</option>
                <option value="h2c">h2c</option>
                <option value="tcp">tcp</option>
                <option value="udp">udp</option>
              </select>
              {service.lbStrategy === 'WEIGHTED' ? (
                <input
                  type="number" min={1} value={d.weight}
                  onChange={(e) => updateRow(i, { weight: parseInt(e.target.value) || 1 })}
                  title={t('services:backends.weight')}
                  className={rowInput}
                />
              ) : <div />}
              <button onClick={() => setService({ backends: form.backends.filter((_, j) => j !== i) })}
                className="p-2 text-red-400 hover:text-danger hover:bg-red-500/10 rounded-lg">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
          ))}
          <button onClick={() => setService({ backends: [...form.backends, emptyBackendRow()] })}
            className="flex items-center gap-1 text-sm text-link hover:text-link-hover py-1">
            <PlusIcon className="h-4 w-4" /> {t('services:backends.addBackend')}
          </button>

          {/* Traefik health check — enabled iff the path is set */}
          <div className="mt-6 pt-6 border-t border-border">
            <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-2">{t('services:backends.healthCheckTitle')}</h3>
            <p className="text-xs text-content-muted mb-1">{t('services:backends.healthCheckHelp')}</p>
            <p className="text-xs text-content-muted mb-4">{t('services:backends.healthMethodHint')}</p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:backends.healthPath')}</label>
                <input type="text" value={form.lbHealthPath} onChange={(e) => setService({ lbHealthPath: e.target.value })}
                  placeholder={t('services:backends.healthPathPlaceholder')} className={inputClass} />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:backends.healthInterval')}</label>
                <input type="text" value={form.lbHealthInterval} onChange={(e) => setService({ lbHealthInterval: e.target.value })}
                  placeholder="10s" className={inputClass} />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:backends.healthTimeout')}</label>
                <input type="text" value={form.lbHealthTimeout} onChange={(e) => setService({ lbHealthTimeout: e.target.value })}
                  placeholder="3s" className={inputClass} />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={updateMut.isPending}
              className={BTN_PRIMARY}>
              {updateMut.isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {service.backends?.map((j: ServiceBackend, i: number) => (
            <div key={j.id || i} className="p-4 bg-surface-tertiary rounded-lg flex items-center gap-3">
              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${j.healthy !== false ? 'bg-green-400' : 'bg-red-400'}`} />
              <span className="text-sm text-content-secondary">{j.backend?.name || '?'}</span>
              <span className="text-base font-mono text-content-primary flex-1">{junctionUrl(j)}</span>
              {service.lbStrategy === 'WEIGHTED' && j.weight && (
                <span className="text-sm text-content-muted">{t('services:backends.weight')}: {j.weight}</span>
              )}
            </div>
          ))}
          {(!service.backends || service.backends.length === 0) && (
            <p className="text-content-muted text-center py-4">{t('services:backends.noBackends')}</p>
          )}

          {isHealthCheckEnabled(service.lbHealthPath || '') && (
            <div className="mt-4 pt-4 border-t border-border">
              <h3 className="text-xs font-semibold text-content-muted uppercase tracking-wider mb-2">{t('services:backends.healthCheckTitle')}</h3>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-content-secondary">{t('services:backends.path')}: <span className="text-content-primary font-mono">{service.lbHealthPath}</span></span>
                <span className="text-content-secondary">{t('services:backends.interval')}: <span className="text-content-primary">{service.lbHealthInterval || '10s'}</span></span>
                <span className="text-content-secondary">{t('services:backends.timeout')}: <span className="text-content-primary">{service.lbHealthTimeout || '3s'}</span></span>
              </div>
            </div>
          )}
          <BackendTlsProbePanel service={service} onRefresh={onRefresh} />
        </div>
      )}
    </div>
  );
}
