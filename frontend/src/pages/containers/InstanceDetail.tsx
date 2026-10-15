// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, FormEvent } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { traefikApi, containerUpdatesApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import { instanceConflictMessage } from '../../lib/instanceConflict';
import useContainerMutations from './useContainerMutations';
import useInstanceVersion from './useInstanceVersion';
import { instanceToFormData, INITIAL_FORM_DATA } from './instanceFormTypes';
import type { InstanceFormData } from './instanceFormTypes';
import ConfigSection from './ConfigSection';
import EntryPointsModal from './EntryPointsModal';
import ConfigPreviewModal from './ConfigPreviewModal';
import type { ConfigPreviewData } from './ConfigPreviewModal';
import WafSummaryTab from './WafSummaryTab';
import InstanceAcmeCard from './InstanceAcmeCard';
import LogsSection from './LogsSection';
import InstanceAdvancedConfig from './InstanceAdvancedConfig';
import UpdateProgressModal from '../../components/updateProgressModal';
import StaticDriftBanner from './StaticDriftBanner';
import InstanceActionButtons from './InstanceActionButtons';
import InstanceDangerZone from './InstanceDangerZone';
import DetailLayout from '../../components/DetailLayout';
import { useAuthStore } from '../../stores/authStore';
import {
  ServerStackIcon,
  DocumentTextIcon, AdjustmentsHorizontalIcon,
  ShieldCheckIcon, CommandLineIcon, ExclamationTriangleIcon, CodeBracketIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';
import { deletionMessage } from '../../lib/deletionImpact';

type TabKey = 'config' | 'entrypoints' | 'waf' | 'logs' | 'preview' | 'advanced' | 'customyaml';
const TAB_KEYS: TabKey[] = ['config', 'entrypoints', 'waf', 'logs', 'preview', 'advanced', 'customyaml'];

export default function InstanceDetail() {
  const { t } = useTranslation(['containers', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { hasPermission } = useAuthStore();
  const [searchParams] = useSearchParams();
  // `?tab=` deep-links from the canvas (Lot 3); the B4 banner sits above every tab.
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(TAB_KEYS.includes(requestedTab as TabKey) ? requestedTab as TabKey : 'config');
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
  const [isEditing, setIsEditing] = useState(false);
  const [configPreview, setConfigPreview] = useState<ConfigPreviewData | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [updateJobInfo, setUpdateJobInfo] = useState<{ jobId: string; mode: 'update' | 'recreate' } | null>(null);

  const { data: instance, isLoading } = useQuery<TraefikInstance>({
    queryKey: ['traefik-instance', id],
    queryFn: () => traefikApi.getInstance(id!).then((res: AxiosResponse) => res.data),
    enabled: !!id,
  });

  const { versionInfo, updateAvailable } = useInstanceVersion(id);

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });

  const noop = () => {};
  const { deployMutation, startMutation, stopMutation, deleteMutation } = useContainerMutations(noop);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => traefikApi.updateInstance(id!, data),
    onSuccess: () => {
      toast.success(t('containers:toasts.updated'));
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (e: unknown) => {
      const conflict = instanceConflictMessage(e, t); // Track 1 lots 2 / 2-bis: named domains, longer toast
      if (conflict) toast.error(conflict, { duration: 10_000 }); else toast.error(getApiErrorMessage(e, t('containers:detail.updateFailedInstance')));
    },
  });

  const autoUpdateMutation = useMutation({
    mutationFn: (autoUpdate: boolean) => traefikApi.setAutoUpdate(id!, autoUpdate),
    onSuccess: (_res, autoUpdate) => {
      toast.success(autoUpdate ? t('containers:detail.autoUpdateEnabled') : t('containers:detail.autoUpdateDisabled'));
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || t('containers:detail.autoUpdateFailed')),
  });

  const startEditing = () => {
    if (instance) {
      setFormData(instanceToFormData(instance));
      setIsEditing(true);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!instance) return;
    // D1(b): waf* fields are written via PATCH /waf/settings (which redeploys a
    // live WAF), NOT via PUT /instances. TODO post-v1: drop waf* handling from
    // PUT /instances backend-side — until then two write paths exist in the API.
    // `standalone` is a UI-only flag of the shared form type: never part of the payload.
    const { wafEnabled, wafMode, wafLevel, standalone, ...instanceFields } = formData;
    void standalone;
    try {
      await updateMutation.mutateAsync({
        ...instanceFields,
        httpPort: parseInt(String(formData.httpPort)),
        httpsPort: parseInt(String(formData.httpsPort)),
        dashboardPort: formData.dashboardPort ? parseInt(String(formData.dashboardPort)) : null,
        parentId: formData.parentId || null,
      });
    } catch (error) {
      toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || t('containers:detail.updateFailedInstance'));
      return;
    }
    // W2: mode/level have a single edit surface (the WAF page) — only the
    // enable flag is written from this form.
    void wafMode; void wafLevel;
    if (formData.role === 'DISPATCHER' && wafEnabled !== instance.wafEnabled) {
      try {
        await traefikApi.updateWafSettings(id!, { wafEnabled });
        // D2(b): settings only — deploying the container stays an explicit action.
        toast.success(instance.wafContainerName
          ? t('containers:waf.settingsApplied')
          : t('containers:waf.settingsSaved'));
        queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
        queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
      } catch (error) {
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || t('containers:waf.settingsFailed'));
      }
    }
  };

  const loadPreview = async () => {
    setConfigLoading(true);
    try {
      const res = await traefikApi.getConfigPreview(id!);
      setConfigPreview(res.data);
    } catch {
      toast.error(t('containers:detail.configLoadFailed'));
    } finally {
      setConfigLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!instance) return;
    const message = deletionMessage({
      intro: t('containers:detail.deleteIntro', { name: instance.name }),
      notes: [
        t('containers:detail.deleteNoteContainer', { container: instance.containerName }),
        ...(instance.wafEnabled ? [t('containers:detail.deleteNoteWaf')] : []),
      ],
    });
    if (await confirm({ title: t('containers:detail.deleteTitle'), message, confirmLabel: t('common:delete'), variant: 'danger' })) {
      deleteMutation.mutate(id!);
      navigate('/containers');
    }
  };

  const handleUpdate = async () => {
    if (!instance) return;
    if (await confirm({ title: t('containers:detail.updateTitle'), message: t('containers:detail.updateConfirm', { name: instance.name }), confirmLabel: t('common:update'), variant: 'warning' })) {
      try {
        const res = await containerUpdatesApi.updateInstance(id!);
        const { jobId } = res.data as { jobId: string };
        setUpdateJobInfo({ jobId, mode: 'update' });
      } catch (error) {
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || t('containers:detail.updateStartFailed'));
      }
    }
  };

  // B4: apply a static-config change — same image, no pull, rollback-protected swap.
  const handleRecreate = async () => {
    if (!instance) return;
    if (await confirm({ title: t('containers:recreateTitle'), message: t('containers:recreateConfirm', { name: instance.name }), confirmLabel: t('containers:recreate'), variant: 'warning' })) {
      try {
        const res = await traefikApi.recreate(id!);
        setUpdateJobInfo({ jobId: res.data.jobId, mode: 'recreate' });
      } catch (error) {
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || t('containers:detail.recreateStartFailed'));
      }
    }
  };

  const back = { label: t('common:back'), onClick: () => navigate('/containers') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!instance) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const masterInstances = instances?.filter(i => i.role === 'MASTER' && i.id !== id) || [];
  const hasDomains = (instance?.domains?.length || 0) > 0;
  const running = instance.status === 'RUNNING';

  const tabItems = [
    { key: 'config', icon: AdjustmentsHorizontalIcon, label: t('containers:tabs.configuration') },
    { key: 'entrypoints', icon: ServerStackIcon, label: t('containers:tabs.entryPoints') },
    // C1: tab visible for every DISPATCHER — when wafEnabled is false it
    // shows an enable CTA instead of being unreachable (activation dead-end).
    ...(instance.role === 'DISPATCHER' ? [{ key: 'waf', icon: ShieldCheckIcon, label: t('containers:tabs.waf') }] : []),
    { key: 'logs', icon: CommandLineIcon, label: t('containers:tabs.logs') },
    { key: 'preview', icon: DocumentTextIcon, label: t('containers:tabs.configPreview') },
    // FEAT-CUSTOMCFG-UI: Master-only raw YAML editor, gated by traefik:admin.
    ...(instance.role === 'MASTER' && hasPermission('traefik:admin') ? [{ key: 'customyaml', icon: CodeBracketIcon, label: t('containers:tabs.advancedYaml') }] : []),
    { key: 'advanced', icon: ExclamationTriangleIcon, label: t('containers:tabs.advanced') },
  ];

  return (
    <DetailLayout
      back={back}
      icon={
        <div className={`p-3 rounded-xl ${running ? 'bg-success-bg' : 'bg-surface-tertiary'}`}>
          <ServerStackIcon className={`h-7 w-7 ${running ? 'text-green-400' : 'text-content-secondary'}`} />
        </div>
      }
      title={instance.name}
      badges={<>
        <span className={`text-xs px-2 py-0.5 rounded ${instance.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>{instance.role}</span>
        <span className={`text-xs px-2 py-0.5 rounded ${running ? 'badge-success' : 'badge-neutral'}`}>{instance.status}</span>
      </>}
      actions={<InstanceActionButtons instance={instance} running={running}
        pending={{ stop: stopMutation.isPending, start: startMutation.isPending, deploy: deployMutation.isPending, autoUpdate: autoUpdateMutation.isPending }}
        onStop={() => stopMutation.mutate(id!)} onStart={() => startMutation.mutate(id!)} onDeploy={() => deployMutation.mutate(id!)}
        onUpdate={handleUpdate} onRecreate={handleRecreate} onToggleAutoUpdate={() => autoUpdateMutation.mutate(!instance.autoUpdate)} />}
      belowHeader={<>
        <StaticDriftBanner drift={versionInfo?.staticConfig} onRecreate={handleRecreate} disabled={instance.status === 'PENDING'} />
        {updateJobInfo && (
          <UpdateProgressModal instanceId={id!} instanceName={instance.name} jobId={updateJobInfo.jobId} mode={updateJobInfo.mode}
            onClose={() => { setUpdateJobInfo(null); queryClient.invalidateQueries({ queryKey: ['traefik-instance-version', id] }); }} />
        )}
      </>}
      tabs={{ items: tabItems, active: activeTab, onChange: (key) => { setActiveTab(key as TabKey); if (key === 'preview') loadPreview(); } }}
    >
      {activeTab === 'config' && (
        <ConfigSection instance={instance} formData={formData} setFormData={setFormData}
          isEditing={isEditing} onStartEdit={startEditing} onCancel={() => setIsEditing(false)}
          onSubmit={handleSubmit} masterInstances={masterInstances} isPending={updateMutation.isPending}
          versionInfo={versionInfo} updateAvailable={updateAvailable}
          />
      )}
      {activeTab === 'config' && <InstanceAcmeCard instance={instance} />}
      {activeTab === 'entrypoints' && (
        <EntryPointsModal selectedInstance={instance} onClose={noop} inline />
      )}
      {/* W3: read-only summary + door to /waf/:id, the single WAF edit surface. */}
      {activeTab === 'waf' && <WafSummaryTab instance={instance} />}
      {activeTab === 'logs' && (
        <LogsSection instance={instance} />
      )}
      {activeTab === 'preview' && (
        configLoading ? (
          <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>
        ) : configPreview ? (
          <ConfigPreviewModal instance={instance} configPreview={configPreview} configLoading={false} onClose={noop} inline />
        ) : (
          <div className="text-center py-12 text-content-secondary">{t('containers:detail.clickToLoadPreview')}</div>
        )
      )}
      {activeTab === 'customyaml' && instance.role === 'MASTER' && hasPermission('traefik:admin') && (
        <InstanceAdvancedConfig instanceId={instance.id} initialValue={instance.customConfig ?? ''} />
      )}
      {activeTab === 'advanced' && (
        <InstanceDangerZone hasDomains={hasDomains} onDelete={handleDelete} />
      )}
    </DetailLayout>
  );
}

