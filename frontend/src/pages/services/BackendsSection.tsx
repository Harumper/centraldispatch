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
import { LOAD_BALANCER_STRATEGY_LABELS, type Service } from '../../types/models';
import type { AxiosError } from 'axios';
import BackendInput from '../../components/BackendInput';
import { useServiceForm } from '../../hooks/useServiceForm';
import { defaultValues, emptyBackendRow, fromService, isHealthCheckEnabled, toUpdatePayload } from '../../lib/serviceFormModel';
import type { BackendRow } from '../../lib/serviceFormModel';
import { BTN_PRIMARY } from '../../lib/ui';
import BackendTlsProbePanel from './BackendTlsProbePanel';
import BackendJunctionRow from './BackendJunctionRow';
import TabSection from './TabSection';
import { useJunctionPostures } from './useJunctionPostures';
import { useBackendAccess } from '../../hooks/useBackendAccess';
import BackendAccessBadge from '../../components/BackendAccessBadge';
import { isLocked, portAllowed, portRange } from '../../lib/backendAccess';

interface BackendsSectionProps {
  service: Service;
  onRefresh: () => void;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';
/** Backend · Port · Protocol · Weight · remove — rem, never px. */
const EDIT_GRID = 'grid grid-cols-[minmax(0,1fr)_6.25rem_7.5rem_3.75rem_2.5rem] gap-2';
const rowInput = 'px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';

/**
 * Backends tab: the junction rows AND the Traefik health check that probes
 * them (the only place it is edited; enabled iff the path is non-empty).
 * Lot E: titled sections (backends · health check · TLS probe · recommendations · strict verification) and ONE row per
 * junction (BackendJunctionRow: name link, protocol chip, LAN / VPN, posture, health in words, probe facts).
 */
export default function BackendsSection({ service, onRefresh }: BackendsSectionProps) {
  const { t } = useTranslation(['services', 'common', 'backends']);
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
  const postures = useJunctionPostures(service);
  const access = useBackendAccess(); // P1 v2: a scoped operator's mode on each backend (empty: unrestricted)
  const nameOf = (id: string | null, host: string) => service.backends?.find((j) => j.backendId === id)?.backend?.name ?? host;
  const weighted = service.lbStrategy === 'WEIGHTED';
  const title = (
    <span className="inline-flex flex-wrap items-center gap-2">
      {t('services:backends.title')}
      <span className="text-xs font-normal px-2 py-0.5 rounded badge-neutral" data-testid="backends-count">{backendCount}</span>
      {service.lbStrategy && <span className="text-xs font-normal px-2 py-0.5 rounded badge-neutral" data-testid="backends-strategy">{t('services:backends.strategy')} · {LOAD_BALANCER_STRATEGY_LABELS[service.lbStrategy]}</span>}
    </span>
  );
  const editButton = !isEditing && (
    <button onClick={startEdit} aria-label={t('common:edit')} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors">
      <PencilIcon className="h-4 w-4" />
    </button>
  );

  return (
    <div className="space-y-8">
      {isEditing ? (
        <TabSection title={title}>
        <div className="space-y-3">
          <div className={`${EDIT_GRID} text-xs font-medium text-content-muted`} data-testid="backends-edit-header">
            <span>{t('services:backends.backend')}</span><span>{t('services:backends.port')}</span><span>{t('services:backends.protocol')}</span>
            <span>{weighted ? t('services:backends.weight') : ''}</span><span />
          </div>
          {form.backends.map((d, i) => {
            const a = d.backendId ? access.get(d.backendId) : undefined;
            const range = portRange(a);
            if (isLocked(a)) return ( // P1 v2: kept exactly as it is — no field, no remove (the server refuses any change)
              <div key={i} className={`${EDIT_GRID} items-center text-sm`} data-testid="backend-row-locked">
                <span className="inline-flex items-center gap-2 min-w-0"><span className="truncate text-content-primary">{nameOf(d.backendId, d.host)}</span><BackendAccessBadge access={a} /></span>
                <span className="font-mono text-content-secondary">{d.port}</span><span className="font-mono text-content-secondary">{d.protocol}</span>
                <span className="text-content-secondary">{weighted ? d.weight : ''}</span><span />
              </div>
            );
            return (
            <div key={i} className={`${EDIT_GRID} items-center`}>
              <BackendInput
                value={{ backendId: d.backendId, host: d.host, ephemeral: d.ephemeral }}
                onChange={(v) => updateRow(i, v)}
              />
              <input
                type="number" min={range?.[0] ?? 1} max={range?.[1] ?? 65535} value={d.port}
                onChange={(e) => updateRow(i, { port: parseInt(e.target.value) || 0 })}
                placeholder={t('services:backends.port')}
                aria-invalid={!portAllowed(a, d.port) || undefined}
                title={range ? t('backends:access.ports', { start: range[0], end: range[1] }) : undefined}
                className={`${rowInput} ${portAllowed(a, d.port) ? '' : 'border-danger'}`}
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
              <button onClick={() => setService({ backends: form.backends.filter((_, j) => j !== i) })} aria-label={t('services:backends.removeRow')}
                className="p-2 text-danger hover:bg-danger-bg rounded-lg">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
            );
          })}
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
        </TabSection>
      ) : (<>
        <TabSection title={title} action={editButton} testId="backends-section">
          {service.backends?.length
            ? <ul className="space-y-3">{service.backends.map((j) => <BackendJunctionRow key={j.id} j={j} weighted={weighted} posture={postures.get(j.id)} access={access.get(j.backendId)} />)}</ul>
            : <p className="text-content-muted text-center py-4">{t('services:backends.noBackends')}</p>}
        </TabSection>
        <TabSection title={t('services:backends.healthCheckTitle')} help={t('services:backends.healthCheckHelp')} testId="health-section">
          {isHealthCheckEnabled(service.lbHealthPath || '') ? (
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-content-secondary">{t('services:backends.path')}: <span className="text-content-primary font-mono">{service.lbHealthPath}</span></span>
              <span className="text-content-secondary">{t('services:backends.interval')}: <span className="text-content-primary">{service.lbHealthInterval || '10s'}</span></span>
              <span className="text-content-secondary">{t('services:backends.timeout')}: <span className="text-content-primary">{service.lbHealthTimeout || '3s'}</span></span>
            </div>
          ) : <p className="text-sm text-content-muted">{t('services:backends.healthCheckOff')}</p>}
        </TabSection>
        <BackendTlsProbePanel service={service} onRefresh={onRefresh} />
      </>      )}
    </div>
  );
}
