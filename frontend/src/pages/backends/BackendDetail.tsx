import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ArrowLeftIcon, ServerStackIcon,
  AdjustmentsHorizontalIcon, LinkIcon, SignalIcon, ExclamationTriangleIcon,
  ArrowPathIcon, CheckCircleIcon, XCircleIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { backendApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import type { Backend } from '../../types/models';
import BackendGeneralTab from './GeneralTab';
import BackendUsageTab from './UsageTab';
import BackendHealthTab from './HealthTab';
import BackendAdvancedTab from './AdvancedTab';

type TabKey = 'general' | 'usage' | 'health' | 'advanced';

export default function BackendDetail() {
  const { t } = useTranslation(['backends', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  const TAB_KEYS: Array<{ key: TabKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'general', label: t('backends:tabs.general'), Icon: AdjustmentsHorizontalIcon },
    { key: 'usage', label: t('backends:tabs.usage'), Icon: LinkIcon },
    { key: 'health', label: t('backends:tabs.health'), Icon: SignalIcon },
    { key: 'advanced', label: t('backends:tabs.advanced'), Icon: ExclamationTriangleIcon },
  ];

  const { data: backend, isLoading } = useQuery<Backend>({
    queryKey: ['backend', id],
    queryFn: () => backendApi.get(id!).then((r: AxiosResponse) => r.data),
    enabled: !!id,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['backend', id] });
    queryClient.invalidateQueries({ queryKey: ['backends'] });
  };

  const updateMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => backendApi.update(id!, data),
    onSuccess: () => { toast.success(t('backends:toasts.updated')); refresh(); },
    onError: (e) => toast.error(e.response?.data?.error || t('backends:toasts.updateFailed')),
  });

  const checkMutation = useMutation({
    mutationFn: () => backendApi.check(id!),
    onSuccess: () => { toast.success(t('backends:toasts.checkComplete')); refresh(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('backends:toasts.checkFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => backendApi.delete(id!),
    onSuccess: () => { toast.success(t('backends:toasts.deleted')); refresh(); navigate('/backends'); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('backends:toasts.deleteFailed')),
  });

  const handleDelete = async () => {
    if (!backend) return;
    const ok = await confirm({
      title: t('backends:confirmDelete.title'),
      message: t('backends:confirmDelete.message', { name: backend.name, host: backend.host }),
      confirmLabel: t('common:delete'),
      variant: 'danger',
    });
    if (ok) deleteMutation.mutate();
  };

  if (isLoading || !backend) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
      </div>
    );
  }

  const usageCount = backend.services?.length || 0;

  return (
    <div className="p-8">
      <button onClick={() => navigate('/backends')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6">
        <ArrowLeftIcon className="h-4 w-4" />
        {t('backends:button.backToBackends')}
      </button>

      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className={`p-4 rounded-xl ${backend.reachable ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
            <ServerStackIcon className={`h-8 w-8 ${backend.reachable ? 'text-green-400' : 'text-red-400'}`} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{backend.name}</h1>
            <div className="flex items-center gap-3 mt-1">
              <p className="text-content-secondary font-mono">{backend.host}</p>
              <span className={`text-xs px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                backend.reachable ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
              }`}>
                {backend.reachable ? <CheckCircleIcon className="h-3 w-3" /> : <XCircleIcon className="h-3 w-3" />}
                {backend.reachable ? t('backends:detail.reachable') : t('backends:detail.unreachable')}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">
                {t('backends:detail.servicesCount', { count: usageCount })}
              </span>
            </div>
          </div>
        </div>
        <button onClick={() => checkMutation.mutate()} disabled={checkMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-secondary border border-border hover:border-primary-500 rounded-lg text-content-primary disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${checkMutation.isPending ? 'animate-spin' : ''}`} />
          {t('backends:button.checkNow')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-border mb-6">
        {TAB_KEYS.map(({ key, label, Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
              activeTab === key
                ? 'border-primary-500 text-primary-400'
                : 'border-transparent text-content-secondary hover:text-content-primary'
            }`}>
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'general' && (
          <BackendGeneralTab backend={backend} onSave={(data) => updateMutation.mutate(data)} isSaving={updateMutation.isPending} />
        )}
        {activeTab === 'usage' && <BackendUsageTab backend={backend} />}
        {activeTab === 'health' && <BackendHealthTab backend={backend} onCheck={() => checkMutation.mutate()} isChecking={checkMutation.isPending} />}
        {activeTab === 'advanced' && <BackendAdvancedTab backend={backend} onDelete={handleDelete} isDeleting={deleteMutation.isPending} />}
      </div>
    </div>
  );
}
