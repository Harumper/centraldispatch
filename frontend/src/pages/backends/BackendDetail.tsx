// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  ServerStackIcon,
  AdjustmentsHorizontalIcon, LinkIcon, SignalIcon,
  ArrowPathIcon, CheckCircleIcon, XCircleIcon, QuestionMarkCircleIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { backendApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import DetailLayout from '../../components/DetailLayout';
import type { Backend } from '../../types/models';
import BackendGeneralTab from './GeneralTab';
import BackendUsageTab from './UsageTab';
import BackendHealthTab from './HealthTab';
import BackendDangerZone from './BackendDangerZone';
import CommandsDialog from '../../components/CommandsDialog';
import { reachabilityClasses } from '../../lib/backendReachability';
import { useBackendLocation } from './useBackendLocation';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy, isEeAvailable } from '../../eeModules';
import { useAuthStore } from '../../stores/authStore';
import { canEditBackend } from '../../lib/backendAccess';

// VPN tab of a remote backend (module, fetched only when the server reports the feature).
const RemoteBackendPanel = eeLazy<{ backendId: string }>('vpn', 'RemoteBackendPanel');
// Lot T4′: the former « Certificate agent » tab is gone (enrollment lives in a domain's Termination tab, lot T7) — a
// read-only note in the General tab says whether this backend has an agent (admin or operator — T6c — + agent module + Pro code).
const BackendAgentNote = eeLazy<{ backendId: string }>('agent', 'BackendAgentNote');

type TabKey = 'general' | 'usage' | 'health' | 'vpn';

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

  /** Commands the server returned with a successful delete (remote backend: remove Nebula from its machine). */
  const [machineCommands, setMachineCommands] = useState<string[] | null>(null);
  const leave = () => { refresh(); navigate('/backends'); };
  const deleteMutation = useMutation({
    mutationFn: () => backendApi.delete(id!),
    onSuccess: (res: { data?: { uninstallCommands?: string[] } }) => {
      toast.success(t('backends:toasts.deleted'));
      // shown only AFTER the delete succeeded (revoked + removed) — never before
      if (res.data?.uninstallCommands?.length) setMachineCommands(res.data.uninstallCommands); else leave();
    },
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

  const location = useBackendLocation(backend ?? {}); // before the early returns (rules of hooks)
  const { vpn, agent: agentFeature } = useFeatures();
  const agentNote = useAuthStore((st) => st.isOperator()) && agentFeature && isEeAvailable('agent'); // lot T6c: admin or operator
  const remote = vpn && !!backend?.meshNodeId;
  const back = { label: t('common:back'), onClick: () => navigate('/backends') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!backend) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const usageCount = backend.services?.length || 0;
  const rc = reachabilityClasses(backend);

  return (
    <DetailLayout
      back={back}
      icon={
        <div className={`p-3 rounded-xl ${rc.iconBg}`}>
          <ServerStackIcon className={`h-7 w-7 ${rc.iconColor}`} />
        </div>
      }
      title={backend.name}
      subtitle={<span className="font-mono">{backend.host}</span>}
      badges={<>
        {location && <span className={`text-xs px-2 py-0.5 rounded ${location.className}`} data-testid="backend-location">{location.label}</span>}
        <span className={`text-xs px-2 py-0.5 rounded inline-flex items-center gap-1 ${rc.badge}`}>
          {rc.state === 'reachable' ? <CheckCircleIcon className="h-3 w-3" /> : rc.state === 'unreachable' ? <XCircleIcon className="h-3 w-3" /> : <QuestionMarkCircleIcon className="h-3 w-3" />}
          {t(`backends:${rc.labelKey}`)}
        </span>
        <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">
          {t('backends:detail.servicesCount', { count: usageCount })}
        </span>
      </>}
      actions={
        <button onClick={() => checkMutation.mutate()} disabled={checkMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-secondary border border-border hover:border-primary-500 rounded-lg text-content-primary disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${checkMutation.isPending ? 'animate-spin' : ''}`} />
          {t('backends:button.checkNow')}
        </button>
      }
      dangerZone={canEditBackend(backend.access) ? <BackendDangerZone backend={backend} onDelete={handleDelete} isDeleting={deleteMutation.isPending} /> : undefined}
      tabs={{
        items: [...TAB_KEYS, ...(remote ? [{ key: 'vpn' as const, label: t('backends:tabs.vpn'), Icon: LockClosedIcon }] : [])].map(({ key, label, Icon }) => ({ key, label, icon: Icon })),
        active: activeTab,
        onChange: (key) => setActiveTab(key as TabKey),
      }}
    >
      {activeTab === 'general' && agentNote && <Suspense fallback={null}><BackendAgentNote backendId={backend.id} /></Suspense>}
      {activeTab === 'general' && (
        <BackendGeneralTab backend={backend} onSave={(data) => updateMutation.mutate(data)} isSaving={updateMutation.isPending} />
      )}
      {activeTab === 'usage' && <BackendUsageTab backend={backend} />}
      {activeTab === 'health' && <BackendHealthTab backend={backend} onCheck={() => checkMutation.mutate()} isChecking={checkMutation.isPending} />}
      {activeTab === 'vpn' && remote && (
        <Suspense fallback={<p className="text-sm text-content-muted">{t('common:loading')}</p>}>
          <RemoteBackendPanel backendId={backend.id} />
        </Suspense>
      )}
      {machineCommands && (
        <CommandsDialog title={t('backends:advanced.machineTitle')} intro={t('backends:advanced.machineIntro')} commands={machineCommands} onClose={leave} />
      )}
    </DetailLayout>
  );
}
