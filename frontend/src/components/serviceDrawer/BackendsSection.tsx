import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import {
  ScaleIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceBackend } from '../../types/models';
import BackendSelector from '../BackendSelector';

interface BackendsSectionProps {
  service: Service;
  isOpen: boolean;
  onToggle: () => void;
  onRefresh?: () => void;
}

interface JunctionDraft {
  backendId: string | null;
  port: number;
  protocol: string;
  weight: number;
}

export default function BackendsSection({ service, isOpen, onRefresh }: BackendsSectionProps) {
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [drafts, setDrafts] = useState<JunctionDraft[]>([]);

  const startEditing = () => {
    setDrafts(
      (service.backends || []).map((j) => ({
        backendId: j.backendId,
        port: j.port,
        protocol: j.protocol || 'http',
        weight: j.weight || 1,
      }))
    );
    setIsEditing(true);
  };

  const cancelEditing = () => { setIsEditing(false); setDrafts([]); };
  const addBackend = () => setDrafts([...drafts, { backendId: null, port: 80, protocol: 'http', weight: 1 }]);
  const removeBackend = (idx: number) => setDrafts(drafts.filter((_, i) => i !== idx));

  const saveMutation = useMutation({
    mutationFn: () => serviceApi.updateService(service.id, {
      loadBalancer: drafts.length > 0,
      backends: drafts.filter((d) => d.backendId && d.port > 0),
    }),
    onSuccess: () => {
      toast.success(t('services:drawer.backendsUpdated'));
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['services'] });
      queryClient.invalidateQueries({ queryKey: ['backends'] });
      queryClient.invalidateQueries({ queryKey: ['backend'] });
      onRefresh?.();
    },
    onError: (error: { response?: { data?: { error?: string } } }) => {
      toast.error(error.response?.data?.error || t('services:drawer.failedUpdateBackends'));
    },
  });

  const hasBackends = service.backends && service.backends.length > 0;
  if (!service.loadBalancer && !hasBackends) return null;

  return (
    <div className="border-b border-border">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-2">
          <ScaleIcon className="h-4 w-4 text-purple-400" />
          <span className="text-content-primary font-medium">{t('services:backends.title')}</span>
          <span className="text-xs text-content-muted">({service.backends?.length || 0})</span>
        </div>
        {!isEditing && (
          <button onClick={startEditing}
            className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="p-4 pt-0 space-y-2">
          {service.lbStrategy && (
            <div className="text-xs text-content-muted mb-2">
              {t('services:backends.strategy')}: {service.lbStrategy.toLowerCase().replace('_', ' ')}
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2">
              {drafts.map((d, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_70px_90px_40px] gap-1 items-center">
                  <BackendSelector
                    value={d.backendId}
                    onChange={(backendId) => {
                      const u = [...drafts]; u[idx] = { ...u[idx], backendId }; setDrafts(u);
                    }}
                  />
                  <input type="number" min={1} max={65535} value={d.port}
                    onChange={(e) => { const u = [...drafts]; u[idx] = { ...u[idx], port: parseInt(e.target.value) || 0 }; setDrafts(u); }}
                    placeholder="Port"
                    className="px-2 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500" />
                  <select value={d.protocol}
                    onChange={(e) => { const u = [...drafts]; u[idx] = { ...u[idx], protocol: e.target.value }; setDrafts(u); }}
                    className="px-2 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:outline-none focus:border-primary-500">
                    <option value="http">http</option>
                    <option value="https">https</option>
                    <option value="h2c">h2c</option>
                    <option value="tcp">tcp</option>
                    <option value="udp">udp</option>
                  </select>
                  <button onClick={() => removeBackend(idx)}
                    className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button onClick={addBackend}
                className="flex items-center gap-1 text-sm text-primary-400 hover:text-primary-300 py-1">
                <PlusIcon className="h-4 w-4" />
                {t('services:backends.addBackend')}
              </button>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={cancelEditing}
                  className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded"
                  title={t('common:cancel')}>
                  <XMarkIcon className="h-5 w-5" />
                </button>
                <button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}
                  className="p-1.5 text-green-400 hover:text-green-300 hover:bg-green-500/10 rounded disabled:opacity-50"
                  title={t('common:save')}>
                  <CheckIcon className="h-5 w-5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              {service.backends?.map((j: ServiceBackend, idx: number) => (
                <div key={j.id || idx} className="flex items-center gap-3 p-3 bg-surface-tertiary rounded-lg">
                  <span className={`w-2 h-2 rounded-full ${j.healthy !== false ? 'bg-green-400' : 'bg-red-400'}`} />
                  <span className="text-content-secondary text-xs">{j.backend?.name || '?'}</span>
                  <span className="text-content-primary font-mono text-sm flex-1">
                    {`${j.protocol}://${j.backend?.host || '?'}:${j.port}`}
                  </span>
                  {service.lbStrategy === 'WEIGHTED' && j.weight && (
                    <span className="text-xs text-content-muted">{t('services:backends.weight')}: {j.weight}</span>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
