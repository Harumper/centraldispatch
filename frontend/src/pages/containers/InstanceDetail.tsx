import { useState, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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
import WafSection from './WafSection';
import WafEnableEmptyState from './WafEnableEmptyState';
import LogsSection from './LogsSection';
import InstanceAdvancedConfig from './InstanceAdvancedConfig';
import UpdateProgressModal from '../../components/updateProgressModal';
import { useAuthStore } from '../../stores/authStore';
import {
  ArrowLeftIcon, ServerStackIcon, TrashIcon, ArrowPathIcon,
  PlayIcon, StopIcon, CogIcon, ArrowUpCircleIcon,
  DocumentTextIcon, AdjustmentsHorizontalIcon,
  ShieldCheckIcon, CommandLineIcon, ExclamationTriangleIcon, CodeBracketIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';

type TabKey = 'config' | 'entrypoints' | 'waf' | 'logs' | 'preview' | 'advanced' | 'customyaml';

export default function InstanceDetail() {
  const { t } = useTranslation(['containers', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { hasPermission } = useAuthStore();
  const [activeTab, setActiveTab] = useState<TabKey>('config');
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
  const [isEditing, setIsEditing] = useState(false);
  const [configPreview, setConfigPreview] = useState<ConfigPreviewData | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [updateJobInfo, setUpdateJobInfo] = useState<{ jobId: string } | null>(null);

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
    const { wafEnabled, wafMode, wafLevel, ...instanceFields } = formData;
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
    if (await confirm({ title: 'Delete instance', message: `Delete "${instance.name}"? This cannot be undone.`, confirmLabel: 'Delete', variant: 'danger' })) {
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
        setUpdateJobInfo({ jobId });
      } catch (error) {
        toast.error((error as AxiosError<{ error?: string }>).response?.data?.error || 'Failed to start update');
      }
    }
  };

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }

  if (!instance) {
    return (
      <div className="p-8">
        <button onClick={() => navigate('/containers')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')}
        </button>
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  const masterInstances = instances?.filter(i => i.role === 'MASTER' && i.id !== id) || [];
  const hasDomains = (instance?.domains?.length || 0) > 0;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/containers')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')}
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${instance.status === 'RUNNING' ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
            <ServerStackIcon className={`h-7 w-7 ${instance.status === 'RUNNING' ? 'text-green-400' : 'text-content-secondary'}`} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{instance.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-xs px-2 py-0.5 rounded ${instance.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>{instance.role}</span>
              <span className={`text-xs px-2 py-0.5 rounded ${instance.status === 'RUNNING' ? 'bg-green-500/20 text-green-300' : 'bg-gray-500/20 text-gray-300'}`}>{instance.status}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {instance.status === 'RUNNING' ? (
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
          <button onClick={() => deployMutation.mutate(id!)} disabled={deployMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 disabled:opacity-50 transition-colors">
            <CogIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} /> {t('containers:deploy')}
          </button>
          <button onClick={handleUpdate} disabled={instance.status === 'PENDING'}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-500/20 text-cyan-400 rounded-lg hover:bg-cyan-500/30 disabled:opacity-50 transition-colors">
            <ArrowUpCircleIcon className="h-4 w-4" /> {t('containers:update')}
          </button>
          <button onClick={() => autoUpdateMutation.mutate(!instance.autoUpdate)} disabled={autoUpdateMutation.isPending}
            title="Opt this instance in to the manual 'run auto-updates' action (master switch in Settings must also be on)"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg disabled:opacity-50 transition-colors ${instance.autoUpdate ? 'bg-primary-500/20 text-primary-300 hover:bg-primary-500/30' : 'bg-surface-tertiary text-content-secondary hover:bg-surface-tertiary/70'}`}>
            <ArrowPathIcon className="h-4 w-4" /> Auto-update: {instance.autoUpdate ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-border/50">
        {([
          { key: 'config' as TabKey, icon: AdjustmentsHorizontalIcon, label: t('containers:tabs.configuration') },
          { key: 'entrypoints' as TabKey, icon: ServerStackIcon, label: t('containers:tabs.entryPoints') },
          // C1: tab visible for every DISPATCHER — when wafEnabled is false it
          // shows an enable CTA instead of being unreachable (activation dead-end).
          ...(instance.role === 'DISPATCHER'
            ? [{ key: 'waf' as TabKey, icon: ShieldCheckIcon, label: t('containers:tabs.waf') }]
            : []),
          { key: 'logs' as TabKey, icon: CommandLineIcon, label: t('containers:tabs.logs') },
          { key: 'preview' as TabKey, icon: DocumentTextIcon, label: t('containers:tabs.configPreview') },
          // FEAT-CUSTOMCFG-UI: Master-only raw YAML editor, gated by traefik:admin.
          ...(instance.role === 'MASTER' && hasPermission('traefik:admin')
            ? [{ key: 'customyaml' as TabKey, icon: CodeBracketIcon, label: t('containers:tabs.advancedYaml') }]
            : []),
          { key: 'advanced' as TabKey, icon: ExclamationTriangleIcon, label: t('containers:tabs.advanced') },
        ]).map(({ key, icon: Icon, label }) => (
          <button key={key} onClick={() => { setActiveTab(key); if (key === 'preview') loadPreview(); }}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
            }`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'config' && (
          <ConfigSection instance={instance} formData={formData} setFormData={setFormData}
            isEditing={isEditing} onStartEdit={startEditing} onCancel={() => setIsEditing(false)}
            onSubmit={handleSubmit} masterInstances={masterInstances} isPending={updateMutation.isPending}
            versionInfo={versionInfo} updateAvailable={updateAvailable}
            />
        )}
        {activeTab === 'entrypoints' && (
          <EntryPointsModal selectedInstance={instance} onClose={noop} inline />
        )}
        {activeTab === 'waf' && (
          instance.wafEnabled ? (
            <WafSection instance={instance} onRefresh={() => {
              queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
              queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
            }} />
          ) : (
            <WafEnableEmptyState instanceId={instance.id} onEnabled={() => {
              queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
              queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
            }} />
          )
        )}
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
      </div>

      {/* Update Progress Modal */}
      {updateJobInfo && instance && (
        <UpdateProgressModal instanceId={id!} instanceName={instance.name}
          jobId={updateJobInfo.jobId} onClose={() => setUpdateJobInfo(null)} />
      )}
    </div>
  );
}

