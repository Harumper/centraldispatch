import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

const TAB_KEYS: Array<{ key: TabKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'general', label: 'General', Icon: AdjustmentsHorizontalIcon },
  { key: 'usage', label: 'Usage', Icon: LinkIcon },
  { key: 'health', label: 'Health', Icon: SignalIcon },
  { key: 'advanced', label: 'Advanced', Icon: ExclamationTriangleIcon },
];

export default function BackendDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('general');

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
    onSuccess: () => { toast.success('Backend updated'); refresh(); },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to update'),
  });

  const checkMutation = useMutation({
    mutationFn: () => backendApi.check(id!),
    onSuccess: () => { toast.success('Health check complete'); refresh(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Check failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => backendApi.delete(id!),
    onSuccess: () => { toast.success('Backend deleted'); refresh(); navigate('/backends'); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Failed to delete'),
  });

  const handleDelete = async () => {
    if (!backend) return;
    const ok = await confirm({
      title: 'Delete backend',
      message: `Delete "${backend.name}" (${backend.host})? This cannot be undone.`,
      confirmLabel: 'Delete',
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
        Back to backends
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
                {backend.reachable ? 'Reachable' : 'Unreachable'}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">
                {usageCount} service{usageCount !== 1 ? 's' : ''}
              </span>
            </div>
          </div>
        </div>
        <button onClick={() => checkMutation.mutate()} disabled={checkMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-secondary border border-border hover:border-primary-500 rounded-lg text-content-primary disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${checkMutation.isPending ? 'animate-spin' : ''}`} />
          Check now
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
