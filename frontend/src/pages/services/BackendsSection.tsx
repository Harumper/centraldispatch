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

interface BackendsSectionProps {
  service: Service;
  onRefresh: () => void;
}

interface JunctionDraft {
  backendId: string | null;
  host: string;
  port: number;
  protocol: string;
  weight: number;
  ephemeral?: boolean;
}

const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

function junctionDisplayUrl(j: ServiceBackend): string {
  const host = j.backend?.host || '?';
  return `${j.protocol}://${host}:${j.port}`;
}

export default function BackendsSection({ service, onRefresh }: BackendsSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [drafts, setDrafts] = useState<JunctionDraft[]>([]);
  const [healthPath, setHealthPath] = useState('');
  const [healthInterval, setHealthInterval] = useState('10s');
  const [healthTimeout, setHealthTimeout] = useState('3s');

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
    const existing: JunctionDraft[] = (service.backends || []).map((j) => ({
      backendId: j.backendId as string | null,
      host: '',
      port: j.port,
      protocol: j.protocol || 'http',
      weight: j.weight || 1,
    }));
    setDrafts(existing);
    setHealthPath(service.lbHealthPath || '');
    setHealthInterval(service.lbHealthInterval || '10s');
    setHealthTimeout(service.lbHealthTimeout || '3s');
    setIsEditing(true);
  };

  const handleSave = () => {
    const valid = drafts
      .filter((d) => (d.backendId || d.host.trim()) && d.port > 0)
      .map((d) => d.backendId
        ? { backendId: d.backendId, port: d.port, protocol: d.protocol, weight: d.weight }
        : { host: d.host.trim(), port: d.port, protocol: d.protocol, weight: d.weight, ephemeral: d.ephemeral === true });
    updateMut.mutate({
      backends: valid,
      lbHealthCheck: healthPath.trim() !== '',
      lbHealthPath: healthPath.trim() || null,
      lbHealthInterval: healthInterval || '10s',
      lbHealthTimeout: healthTimeout || '3s',
    });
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
          <button onClick={startEdit} className="p-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-3">
          {drafts.map((d, i) => (
            <div key={i} className="grid grid-cols-[1fr_100px_120px_60px_40px] gap-2 items-center">
              <BackendInput
                value={{ backendId: d.backendId, host: d.host, ephemeral: d.ephemeral }}
                onChange={(v) => { const u = [...drafts]; u[i] = { ...u[i], ...v }; setDrafts(u); }}
              />
              <input
                type="number" min={1} max={65535} value={d.port}
                onChange={(e) => { const u = [...drafts]; u[i] = { ...u[i], port: parseInt(e.target.value) || 0 }; setDrafts(u); }}
                placeholder="Port"
                className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50"
              />
              <select
                value={d.protocol}
                onChange={(e) => { const u = [...drafts]; u[i] = { ...u[i], protocol: e.target.value }; setDrafts(u); }}
                className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50"
              >
                <option value="http">http</option>
                <option value="https">https</option>
                <option value="h2c">h2c</option>
                <option value="tcp">tcp</option>
                <option value="udp">udp</option>
              </select>
              {service.lbStrategy === 'WEIGHTED' ? (
                <input
                  type="number" min={1} value={d.weight}
                  onChange={(e) => { const u = [...drafts]; u[i] = { ...u[i], weight: parseInt(e.target.value) || 1 }; setDrafts(u); }}
                  className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50"
                />
              ) : <div />}
              <button onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}
                className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>
          ))}
          <button onClick={() => setDrafts([...drafts, { backendId: null, host: '', port: 80, protocol: 'http', weight: 1 }])}
            className="flex items-center gap-1 text-sm text-primary-400 hover:text-primary-300 py-1">
            <PlusIcon className="h-4 w-4" /> {t('services:backends.addBackend')}
          </button>

          {/* Traefik Health Check Config */}
          <div className="mt-6 pt-6 border-t border-border">
            <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">Traefik Health Check</h3>
            <p className="text-xs text-content-muted mb-4">
              When a health path is configured, Traefik will check each backend and remove unhealthy ones from rotation. Leave empty to disable.
            </p>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm text-content-secondary mb-1">Health Path</label>
                <input type="text" value={healthPath} onChange={(e) => setHealthPath(e.target.value)}
                  placeholder="/health (empty = disabled)" className={inputClass} />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">Check Interval</label>
                <input type="text" value={healthInterval} onChange={(e) => setHealthInterval(e.target.value)}
                  placeholder="10s" className={inputClass} />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">Timeout</label>
                <input type="text" value={healthTimeout} onChange={(e) => setHealthTimeout(e.target.value)}
                  placeholder="3s" className={inputClass} />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setIsEditing(false)} className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">{t('common:cancel')}</button>
            <button onClick={handleSave} disabled={updateMut.isPending}
              className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white disabled:opacity-50">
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
              <span className="text-base font-mono text-content-primary flex-1">{junctionDisplayUrl(j)}</span>
              {service.lbStrategy === 'WEIGHTED' && j.weight && (
                <span className="text-sm text-content-muted">weight: {j.weight}</span>
              )}
            </div>
          ))}
          {(!service.backends || service.backends.length === 0) && (
            <p className="text-content-muted text-center py-4">{t('services:backends.noBackends')}</p>
          )}

          {/* Traefik Health Check Status */}
          {service.lbHealthPath && (
            <div className="mt-4 pt-4 border-t border-border">
              <h3 className="text-xs font-semibold text-content-muted uppercase tracking-wider mb-2">Traefik Health Check</h3>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-content-secondary">Path: <span className="text-content-primary font-mono">{service.lbHealthPath}</span></span>
                <span className="text-content-secondary">Interval: <span className="text-content-primary">{service.lbHealthInterval || '10s'}</span></span>
                <span className="text-content-secondary">Timeout: <span className="text-content-primary">{service.lbHealthTimeout || '3s'}</span></span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
