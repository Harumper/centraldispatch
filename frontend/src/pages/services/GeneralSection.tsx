// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { PencilIcon } from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';
import type { AxiosError } from 'axios';
import LoadBalancerFields from './LoadBalancerFields';
import UnverifiedHttpsWarning from '../../components/UnverifiedHttpsWarning';
import { useServiceForm } from '../../hooks/useServiceForm';
import { defaultValues, hasHttpsBackend, deriveServiceType, fromService, isHealthCheckEnabled, toUpdatePayload } from '../../lib/serviceFormModel';
import { BTN_PRIMARY } from '../../lib/ui';

interface GeneralSectionProps {
  service: Service;
  onRefresh: () => void;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

function InfoCard({ label, value, hint }: { label: string; value: string | undefined; hint?: string }) {
  return (
    <div className="p-4 bg-surface-tertiary rounded-lg">
      <p className="text-sm text-content-secondary mb-1">{label}</p>
      <p className="text-base text-content-primary">{value || '-'}</p>
      {hint && <p className="text-xs text-content-muted mt-1">{hint}</p>}
    </div>
  );
}

export default function GeneralSection({ service, onRefresh }: GeneralSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const { values, setValues, setService, validate } = useServiceForm(null, {
    initial: { ...defaultValues(), service: fromService(service) },
  });
  const form = values.service;

  useEffect(() => {
    setValues(v => ({ ...v, service: fromService(service) }));
  }, [service, setValues]);

  const updateMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.updateService(service.id, data),
    onSuccess: () => {
      toast.success(t('services:drawer.serviceUpdated'));
      queryClient.invalidateQueries({ queryKey: ['service', service.id] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
      setIsEditing(false);
      onRefresh();
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:drawer.failedUpdate')),
  });

  const handleSave = () => {
    const res = validate(['identity', 'loadBalancer', 'monitoring']);
    if (!res.ok) {
      const [field, message] = Object.entries(res.errors)[0];
      toast.error(`${field}: ${message}`);
      return;
    }
    updateMut.mutate(toUpdatePayload('general', form));
  };

  const healthSummary = isHealthCheckEnabled(service.lbHealthPath || '')
    ? `${service.lbHealthPath} · ${service.lbHealthInterval || '10s'} · ${service.lbHealthTimeout || '3s'}`
    : t('services:general.healthCheckDisabled');
  const httpMonitoring = form.healthCheckMethod === 'HEAD' || form.healthCheckMethod === 'GET';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('services:general.serviceInfo')}</h2>
        {!isEditing && (
          <button onClick={() => setIsEditing(true)} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <UnverifiedHttpsWarning service={form} className="mb-6" />

      {isEditing ? (
        <div className="space-y-6">
          {/* Basic info */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.basic')}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.name')}</label>
                <input type="text" value={form.name} onChange={e => setService({ name: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.type')}</label>
                <div className={`${inputClass} opacity-70 cursor-not-allowed`} aria-readonly="true">{form.type}</div>
                <p className="text-xs text-content-muted mt-1">{t('services:general.typeDerivedHelp')}</p>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.environment')}</label>
                <select value={form.environment} onChange={e => setService({ environment: e.target.value })} className={inputClass}>
                  <option value="">{t('common:notSpecified')}</option><option value="production">{t('services:env.production')}</option>
                  <option value="staging">{t('services:env.staging')}</option><option value="development">{t('services:env.development')}</option>
                  <option value="testing">{t('services:env.testing')}</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.tags')}</label>
                <input type="text" value={form.tags} onChange={e => setService({ tags: e.target.value })} placeholder="api, backend" className={inputClass} />
              </div>
              <div className="col-span-2">
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.description')}</label>
                <input type="text" value={form.description} onChange={e => setService({ description: e.target.value })} className={inputClass} />
              </div>
              {/* Track 1 lot 4: only for https backends — still shown while checked, so a stale value can be cleared. */}
              {(hasHttpsBackend(form) || form.insecureSkipVerify) && <label className="col-span-2 flex items-start gap-3 p-3 bg-surface-tertiary/40 border border-border-secondary rounded-lg cursor-pointer hover:border-amber-500/40">
                <input type="checkbox" checked={form.insecureSkipVerify}
                  onChange={e => setService({ insecureSkipVerify: e.target.checked })}
                  className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-amber-500 focus:ring-amber-500" />
                <div className="flex-1">
                  <span className="text-sm text-content-primary font-medium">{t('services:general.skipTlsVerify')}</span>
                  <p className="text-xs text-content-muted mt-0.5">{t('services:general.skipTlsVerifyHelp')}</p>
                  {!hasHttpsBackend(form) && <p className="text-xs text-warning mt-1">{t('services:general.skipTlsVerifyNoEffect')}</p>}
                </div>
              </label>}
            </div>
          </div>

          {/* Monitoring (CentralDispatch's own health check) */}
          <div className="space-y-4 pt-4 border-t border-border">
            <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:monitoring.title')}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.healthCheckMethod')}</label>
                <select value={form.healthCheckMethod} onChange={e => setService({ healthCheckMethod: e.target.value })} className={inputClass}>
                  <option value="TCP">{t('services:monitoring.methodTcp')}</option><option value="HEAD">{t('services:monitoring.methodHead')}</option>
                  <option value="GET">{t('services:monitoring.methodGet')}</option><option value="ICMP">{t('services:monitoring.methodIcmp')}</option>
                  <option value="NONE">{t('services:monitoring.methodNone')}</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.checkInterval')}</label>
                <input type="number" value={form.healthCheckInterval} min={10} onChange={e => setService({ healthCheckInterval: parseInt(e.target.value) || 60 })} className={inputClass} />
              </div>
              {httpMonitoring && (
                <div className="col-span-2">
                  <label className="text-sm text-content-secondary mb-1 block">{t('services:general.healthEndpoint')}</label>
                  <input type="text" value={form.healthEndpoint} onChange={e => setService({ healthEndpoint: e.target.value })} placeholder="/health" className={inputClass} />
                </div>
              )}
            </div>
          </div>

          <LoadBalancerFields service={form} setService={setService} />

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={updateMut.isPending}
              className={BTN_PRIMARY}>
              {updateMut.isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-6">
          <InfoCard label={t('services:general.name')} value={service.name} />
          <InfoCard label={t('services:general.type')} value={deriveServiceType(service)} hint={t('services:general.typeDerivedHelp')} />
          <InfoCard label={t('services:general.description')} value={service.description || '-'} />
          <InfoCard label={t('services:general.environment')} value={service.environment || '-'} />
          <InfoCard label={t('services:general.healthCheckMethod')} value={service.healthCheckMethod || 'TCP'} />
          <InfoCard label={t('services:general.healthEndpoint')} value={service.healthEndpoint || '-'} />
          <InfoCard label={t('services:general.checkInterval')} value={`${service.healthCheckInterval || 60}s`} />
          <InfoCard label={t('services:general.tags')} value={service.tags?.length ? service.tags.join(', ') : '-'} />
          <InfoCard label={t('services:general.loadBalancer')} value={service.loadBalancer ? `${service.lbStrategy || 'ROUND_ROBIN'}` : t('common:disabled')} />
          <InfoCard label={t('services:general.healthCheckSummary')} value={healthSummary} hint={t('services:general.healthCheckEditHint')} />
        </div>
      )}
    </div>
  );
}
