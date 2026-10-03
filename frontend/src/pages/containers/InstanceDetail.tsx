// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, FormEvent } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { traefikApi, containerUpdatesApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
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
import DetailLayout from '../../components/DetailLayout';
import { useAuthStore } from '../../stores/authStore';
import {
  ServerStackIcon, TrashIcon, ArrowPathIcon,
  PlayIcon, StopIcon, CogIcon, ArrowUpCircleIcon,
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
      toast.success('Instance updated');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to update instance')),
  });

  const autoUpdateMutation = useMutation({
    mutationFn: (autoUpdate: boolean) => traefikApi.setAutoUpdate(id!, autoUpdate),
    onSuccess: (_res, autoUpdate) => {
      toast.success(autoUpdate ? 'Auto-update enabled for this instance' : 'Auto-update disabled');
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || 'Failed to update auto-update'),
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
      toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || 'Failed to update instance');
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
      toast.error('Failed to load config');
    } finally {
      setConfigLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!instance) return;
    const message = deletionMessage({
      intro: `Delete "${instance.name}"?`,
      notes: [
        `The Traefik container "${instance.containerName}" and its generated configuration will be removed.`,
        ...(instance.wafEnabled ? ['Its WAF container will be undeployed.'] : []),
      ],
    });
    if (await confirm({ title: 'Delete instance', message, confirmLabel: 'Delete', variant: 'danger' })) {
      deleteMutation.mutate(id!);
      navigate('/containers');
    }
  };

  const handleUpdate = async () => {
    if (!instance) return;
    if (await confirm({ title: 'Update Traefik', message: `Update "${instance.name}" to latest version?\n\nThis will pull the latest image, stop, remove, and recreate the container.`, confirmLabel: 'Update', variant: 'warning' })) {
      try {
        const res = await containerUpdatesApi.updateInstance(id!);
        const { jobId } = res.data as { jobId: string };
        setUpdateJobInfo({ jobId, mode: 'update' });
      } catch (error) {
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || 'Failed to start update');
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
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || 'Failed to start recreate');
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
        <div className={`p-3 rounded-xl ${running ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
          <ServerStackIcon className={`h-7 w-7 ${running ? 'text-green-400' : 'text-content-secondary'}`} />
        </div>
      }
      title={instance.name}
      badges={<>
        <span className={`text-xs px-2 py-0.5 rounded ${instance.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>{instance.role}</span>
        <span className={`text-xs px-2 py-0.5 rounded ${running ? 'bg-green-500/20 text-green-300' : 'bg-gray-500/20 text-gray-300'}`}>{instance.status}</span>
      </>}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {running ? (
            <button onClick={() => stopMutation.mutate(id!)} disabled={stopMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 disabled:opacity-50 transition-colors">
              <StopIcon className={`h-4 w-4 ${stopMutation.isPending ? 'animate-pulse' : ''}`} />
              {stopMutation.isPending ? 'Stopping…' : t('containers:stop')}
            </button>
          ) : instance.status === 'STOPPED' ? (
            <button onClick={() => startMutation.mutate(id!)} disabled={startMutation.isPending}
              className="flex items-center gap-2 px-4 py-2 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 disabled:opacity-50 transition-colors">
              <PlayIcon className={`h-4 w-4 ${startMutation.isPending ? 'animate-pulse' : ''}`} />
              {startMutation.isPending ? 'Starting…' : t('containers:start')}
            </button>
          ) : null}
          <button onClick={() => deployMutation.mutate(id!)} disabled={deployMutation.isPending} title={t('containers:deployHint')}
            className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 disabled:opacity-50 transition-colors">
            <CogIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} /> {t('containers:deploy')}
          </button>
          <button onClick={handleUpdate} disabled={instance.status === 'PENDING'} title={t('containers:updateHint')}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-500/20 text-cyan-400 rounded-lg hover:bg-cyan-500/30 disabled:opacity-50 transition-colors">
            <ArrowUpCircleIcon className="h-4 w-4" /> {t('containers:update')}
          </button>
          <button onClick={handleRecreate} disabled={instance.status === 'PENDING'} title={t('containers:recreateHint')}
            className="flex items-center gap-2 px-4 py-2 bg-amber-500/20 text-amber-300 rounded-lg hover:bg-amber-500/30 disabled:opacity-50 transition-colors">
            <ArrowPathIcon className="h-4 w-4" /> {t('containers:recreate')}
          </button>
          <button onClick={() => autoUpdateMutation.mutate(!instance.autoUpdate)} disabled={autoUpdateMutation.isPending}
            title="Opt this instance in to the manual 'run auto-updates' action (master switch in Settings must also be on)"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg disabled:opacity-50 transition-colors ${instance.autoUpdate ? 'bg-primary-500/20 text-primary-300 hover:bg-primary-500/30' : 'bg-surface-tertiary text-content-secondary hover:bg-surface-tertiary/70'}`}>
            <ArrowPathIcon className="h-4 w-4" /> Auto-update: {instance.autoUpdate ? 'On' : 'Off'}
          </button>
        </div>
      }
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
          <div className="text-center py-12 text-content-secondary">Click tab to load config preview</div>
        )
      )}
      {activeTab === 'customyaml' && instance.role === 'MASTER' && hasPermission('traefik:admin') && (
        <InstanceAdvancedConfig instanceId={instance.id} initialValue={instance.customConfig ?? ''} />
      )}
      {activeTab === 'advanced' && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
            <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
          </div>
          <div className="border border-red-500/20 rounded-lg p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-content-secondary">{t('containers:deleteInstance')}</p>
                <p className="text-xs text-content-muted mt-0.5">
                  {hasDomains ? t('containers:danger.detachDomainsFirst') : t('containers:danger.deleteDescription')}
                </p>
              </div>
              <button onClick={handleDelete} disabled={hasDomains}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                <TrashIcon className="h-4 w-4" /> {t('containers:deleteInstance')}
              </button>
            </div>
          </div>
        </div>
      )}
    </DetailLayout>
  );
}

