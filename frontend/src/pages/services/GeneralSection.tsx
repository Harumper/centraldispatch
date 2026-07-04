import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { PencilIcon } from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';
import type { AxiosError } from 'axios';
import LoadBalancerFields from './LoadBalancerFields';

interface GeneralSectionProps {
  service: Service;
  onRefresh: () => void;
}

interface InfoForm {
  name: string; description: string; protocol: string;
  type: string;
  environment: string; healthEndpoint: string; tags: string;
  healthCheckMethod: string; healthCheckInterval: string;
  loadBalancer: boolean;
  lbStrategy: string;
  lbStickySessions: boolean;
  lbCookieName: string;
  lbHealthCheck: boolean;
  lbHealthPath: string;
  lbHealthInterval: string;
  lbHealthTimeout: string;
  lbPassHostHeader: boolean;
  insecureSkipVerify: boolean;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

function InfoCard({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div className="p-4 bg-surface-tertiary rounded-lg">
      <p className="text-sm text-content-secondary mb-1">{label}</p>
      <p className="text-base text-content-primary">{value || '-'}</p>
    </div>
  );
}

export default function GeneralSection({ service, onRefresh }: GeneralSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<InfoForm>({
    name: '', description: '', protocol: 'http',
    type: 'HTTP',
    environment: '', healthEndpoint: '', tags: '',
    healthCheckMethod: 'TCP', healthCheckInterval: '60',
    loadBalancer: false, lbStrategy: 'WRR', lbStickySessions: false,
    lbCookieName: '', lbHealthCheck: false, lbHealthPath: '',
    lbHealthInterval: '30s', lbHealthTimeout: '5s', lbPassHostHeader: true,
    insecureSkipVerify: false,
  });

  useEffect(() => {
    const s = service as Service & {
      type?: string;
      loadBalancer?: boolean; lbStrategy?: string; lbStickySessions?: boolean;
      lbCookieName?: string | null; lbHealthCheck?: boolean; lbHealthPath?: string | null;
      lbHealthInterval?: string; lbHealthTimeout?: string; lbPassHostHeader?: boolean;
      insecureSkipVerify?: boolean;
    };
    setForm({
      name: s.name || '', description: s.description || '',
      protocol: s.protocol || 'http',
      type: s.type || 'HTTP',
      environment: s.environment || '',
      healthEndpoint: s.healthEndpoint || '', tags: s.tags?.join(', ') || '',
      healthCheckMethod: s.healthCheckMethod || 'TCP',
      healthCheckInterval: String(s.healthCheckInterval || 60),
      loadBalancer: s.loadBalancer ?? false,
      lbStrategy: s.lbStrategy || 'WRR',
      lbStickySessions: s.lbStickySessions ?? false,
      lbCookieName: s.lbCookieName || '',
      lbHealthCheck: s.lbHealthCheck ?? false,
      lbHealthPath: s.lbHealthPath || '',
      lbHealthInterval: s.lbHealthInterval || '30s',
      lbHealthTimeout: s.lbHealthTimeout || '5s',
      lbPassHostHeader: s.lbPassHostHeader ?? true,
      insecureSkipVerify: s.insecureSkipVerify ?? false,
    });
  }, [service]);

  const updateMut = useMutation({
    mutationFn: (data: Record<string, unknown>) => serviceApi.updateService(service.id, data),
    onSuccess: () => {
      toast.success('Service updated');
      queryClient.invalidateQueries({ queryKey: ['service', service.id] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
      setIsEditing(false);
      onRefresh();
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Update failed'),
  });

  const handleSave = () => {
    updateMut.mutate({
      name: form.name, description: form.description, protocol: form.protocol,
      type: form.type,
      environment: form.environment, healthEndpoint: form.healthEndpoint,
      healthCheckMethod: form.healthCheckMethod, healthCheckInterval: parseInt(form.healthCheckInterval) || 60,
      tags: form.tags ? form.tags.split(/[\s,]+/).map(t => t.trim()).filter(Boolean) : [],
      loadBalancer: form.loadBalancer,
      lbStrategy: form.lbStrategy,
      lbStickySessions: form.lbStickySessions,
      lbCookieName: form.lbCookieName || null,
      lbHealthCheck: form.lbHealthCheck,
      lbHealthPath: form.lbHealthPath || null,
      lbHealthInterval: form.lbHealthInterval,
      lbHealthTimeout: form.lbHealthTimeout,
      lbPassHostHeader: form.lbPassHostHeader,
      insecureSkipVerify: form.insecureSkipVerify,
    });
  };

  const s = service as Service & {
    type?: string;
    loadBalancer?: boolean; lbStrategy?: string;
  };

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

      {isEditing ? (
        <div className="space-y-6">
          {/* Basic info */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.basic', 'Basic')}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.name')}</label>
                <input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.type', 'Type')}</label>
                <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={inputClass}>
                  <option value="HTTP">HTTP</option>
                  <option value="TCP">TCP</option>
                  <option value="UDP">UDP</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.protocol')}</label>
                <select value={form.protocol} onChange={e => setForm({ ...form, protocol: e.target.value })} className={inputClass}>
                  <option value="http">HTTP</option><option value="https">HTTPS</option>
                  <option value="h2c">H2C</option><option value="tcp">TCP</option><option value="udp">UDP</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.environment')}</label>
                <select value={form.environment} onChange={e => setForm({ ...form, environment: e.target.value })} className={inputClass}>
                  <option value="">None</option><option value="production">Production</option>
                  <option value="staging">Staging</option><option value="development">Development</option>
                  <option value="testing">Testing</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.tags')}</label>
                <input type="text" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} placeholder="api, backend" className={inputClass} />
              </div>
              <div className="col-span-2">
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.description')}</label>
                <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputClass} />
              </div>
              <label className="col-span-2 flex items-start gap-3 p-3 bg-surface-tertiary/40 border border-border-secondary rounded-lg cursor-pointer hover:border-amber-500/40">
                <input type="checkbox" checked={form.insecureSkipVerify}
                  onChange={e => setForm({ ...form, insecureSkipVerify: e.target.checked })}
                  className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-amber-500 focus:ring-amber-500" />
                <div className="flex-1">
                  <span className="text-sm text-content-primary font-medium">Skip TLS verification</span>
                  <p className="text-xs text-content-muted mt-0.5">
                    Accept self-signed / mismatched certs on the backend (Proxmox, iDRAC, IPMI, …). Only enable for trusted LAN backends.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Health check */}
          <div className="space-y-4 pt-4 border-t border-border">
            <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.healthCheck', 'Health check')}</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.healthCheckMethod')}</label>
                <select value={form.healthCheckMethod} onChange={e => setForm({ ...form, healthCheckMethod: e.target.value })} className={inputClass}>
                  <option value="TCP">TCP (port open)</option><option value="HEAD">HTTP HEAD</option>
                  <option value="GET">HTTP GET</option><option value="ICMP">ICMP Ping</option>
                  <option value="NONE">Disabled</option>
                </select>
              </div>
              <div>
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.checkInterval')}</label>
                <input type="number" value={form.healthCheckInterval} min={10} onChange={e => setForm({ ...form, healthCheckInterval: e.target.value })} className={inputClass} />
              </div>
              <div className="col-span-2">
                <label className="text-sm text-content-secondary mb-1 block">{t('services:general.healthEndpoint')}</label>
                <input type="text" value={form.healthEndpoint} onChange={e => setForm({ ...form, healthEndpoint: e.target.value })} placeholder="/health" className={inputClass} />
              </div>
            </div>
          </div>

          {/* Proxy — applies with or without the load balancer. iDRAC/IPMI
              appliances 400 on a foreign Host, so this must be reachable here. */}
          <div className="space-y-3 pt-4 border-t border-border">
            <h3 className="text-xs font-semibold text-content-muted uppercase">{t('services:general.proxy', 'Proxy')}</h3>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={form.lbPassHostHeader}
                onChange={e => setForm({ ...form, lbPassHostHeader: e.target.checked })}
                className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
              <span>
                <span className="block text-sm text-content-secondary">{t('services:general.lbPassHostHeader', 'Transmettre l’en-tête Host')}</span>
                <span className="block text-xs text-content-muted">{t('services:general.lbPassHostHeaderHelp', 'Transmet l’hôte public au backend. Décochez pour les appliances qui exigent leur propre hôte (iDRAC, IPMI…).')}</span>
              </span>
            </label>
          </div>

          <LoadBalancerFields form={form} setForm={setForm} />

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={updateMut.isPending}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
              {updateMut.isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-6">
          <InfoCard label={t('services:general.name')} value={service.name} />
          <InfoCard label={t('services:general.type', 'Type')} value={s.type || 'HTTP'} />
          <InfoCard label={t('services:general.protocol')} value={service.protocol?.toUpperCase()} />
          <InfoCard label={t('services:general.description')} value={service.description || '-'} />
          <InfoCard label={t('services:general.environment')} value={service.environment || '-'} />
          <InfoCard label={t('services:general.healthCheckMethod')} value={service.healthCheckMethod || 'TCP'} />
          <InfoCard label={t('services:general.healthEndpoint')} value={service.healthEndpoint || '-'} />
          <InfoCard label={t('services:general.checkInterval')} value={`${service.healthCheckInterval || 60}s`} />
          <InfoCard label={t('services:general.tags')} value={service.tags?.length ? service.tags.join(', ') : '-'} />
          <InfoCard label={t('services:general.loadBalancer', 'Load balancer')} value={s.loadBalancer ? `${s.lbStrategy || 'WRR'}` : t('common:disabled')} />
        </div>
      )}
    </div>
  );
}
