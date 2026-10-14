// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { containerUpdatesApi } from '../../services/api';
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  ClockIcon,
  PlayIcon,
} from '@heroicons/react/24/outline';
import type { ContainerUpdateConfig } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';
import { formatDate } from '../../utils/formatDate';
import { useAutoUpdatesRun } from './useAutoUpdatesRun';
import UpdateAllRow from './UpdateAllRow';

interface SchedulePreset {
  value: string;
  label: string;
}

interface UpdateStatusResponse {
  config?: ContainerUpdateConfig;
  pendingUpdates?: number;
  pendingInstances?: Array<{ instanceId: string; instanceName: string }>;
}

interface CheckAllResponse {
  checked: number;
  updates: unknown[];
}

export default function ContainerUpdatesSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery<ContainerUpdateConfig>({
    queryKey: ['container-update-config'],
    queryFn: () => containerUpdatesApi.getConfig().then((r: AxiosResponse) => r.data),
  });

  const { data: status } = useQuery<UpdateStatusResponse>({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((r: AxiosResponse) => r.data),
  });

  const { data: schedules } = useQuery<SchedulePreset[]>({
    queryKey: ['container-update-schedules'],
    queryFn: () => containerUpdatesApi.getSchedules().then((r: AxiosResponse) => r.data),
  });

  const updateConfigMutation = useMutation({
    mutationFn: (data: Partial<ContainerUpdateConfig>) => containerUpdatesApi.updateConfig(data),
    onSuccess: () => {
      toast.success(t('settings:updates.configUpdated'));
      queryClient.invalidateQueries({ queryKey: ['container-update-config'] });
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || t('settings:updates.configUpdateFailed')),
  });

  const checkNowMutation = useMutation({
    mutationFn: () => containerUpdatesApi.checkAll(),
    onSuccess: (res: AxiosResponse<CheckAllResponse>) => {
      const { checked, updates } = res.data;
      if (updates.length > 0) {
        toast.success(t('settings:updates.foundUpdates', { count: updates.length }));
      } else {
        toast.success(t('settings:updates.allUpToDate', { count: checked }));
      }
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || t('settings:updates.checkFailed')),
  });

  const runAutoUpdates = useAutoUpdatesRun('opt-in');
  const updateAll = useAutoUpdatesRun('all-available');
  const anyRunPending = runAutoUpdates.isPending || updateAll.isPending;

  if (isLoading) {
    return (
      <div>
        <div className="animate-pulse h-40 bg-surface-tertiary rounded"></div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
        <ArrowPathIcon className="h-5 w-5 mr-2 text-blue-400" />{t('settings:updates.containerAutoUpdates')}
      </h2>

      {status && (
        <div className={`mb-4 p-3 rounded-lg flex items-center justify-between ${
          config?.enabled ? 'bg-green-500/10 border border-success-border' : 'bg-surface-tertiary/50 border border-border-secondary'
        }`}>
          <div className="flex items-center">
            {config?.enabled ? (
              <><CheckCircleIcon className="h-5 w-5 text-green-400 mr-2" /><span className="text-green-400">{t('settings:updates.checkingEnabled')}</span></>
            ) : (
              <><ExclamationTriangleIcon className="h-5 w-5 text-content-secondary mr-2" /><span className="text-content-secondary">{t('settings:updates.checkingDisabled')}</span></>
            )}
          </div>
          {status.pendingUpdates && status.pendingUpdates > 0 && (
            <span className="px-2 py-1 bg-yellow-500/20 text-yellow-400 text-sm rounded">{t('settings:updates.updatesAvailable', { count: status.pendingUpdates })}</span>
          )}
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between py-2">
          <div><p className="text-content-primary">{t('settings:updates.enableCheckingTitle')}</p><p className="text-content-secondary text-sm">{t('settings:updates.enableCheckingHint')}</p></div>
          <button onClick={() => updateConfigMutation.mutate({ enabled: !config?.enabled })} disabled={updateConfigMutation.isPending}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${config?.enabled ? 'bg-green-600' : 'bg-border-secondary'}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${config?.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        <div>
          <label className="block text-sm text-content-secondary mb-2 flex items-center"><ClockIcon className="h-4 w-4 mr-1" />{t('settings:updates.checkSchedule')}</label>
          <select value={config?.checkSchedule || '0 */6 * * *'}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => updateConfigMutation.mutate({ checkSchedule: e.target.value })}
            disabled={updateConfigMutation.isPending}
            className="w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500">
            {schedules?.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}
          </select>
        </div>

        <div className="flex items-center justify-between py-2 border-t border-border pt-4">
          <div className="pr-4"><p className="text-content-primary">{t('settings:updates.masterSwitch')}</p><p className="text-content-secondary text-sm">{t('settings:updates.masterSwitchHint')}</p></div>
          <button onClick={() => updateConfigMutation.mutate({ autoUpdate: !config?.autoUpdate })} disabled={updateConfigMutation.isPending}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${config?.autoUpdate ? 'bg-primary-600' : 'bg-border-secondary'}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${config?.autoUpdate ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {config?.autoUpdate && (
          <div className="bg-surface-tertiary/50 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div><p className="text-content-primary text-sm">{t('settings:updates.maintenanceWindow')}</p><p className="text-content-secondary text-xs">{t('settings:updates.maintenanceWindowHint')}</p></div>
              <button onClick={() => updateConfigMutation.mutate({ maintenanceWindowEnabled: !config?.maintenanceWindowEnabled })}
                disabled={updateConfigMutation.isPending}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${config?.maintenanceWindowEnabled ? 'bg-primary-600' : 'bg-border-secondary'}`}>
                <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${config?.maintenanceWindowEnabled ? 'translate-x-5' : 'translate-x-1'}`} />
              </button>
            </div>
            {config?.maintenanceWindowEnabled && (
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="block text-xs text-content-secondary mb-1">{t('settings:updates.startHour')}</label>
                  <select value={config?.maintenanceWindowStart ?? 2}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => updateConfigMutation.mutate({ maintenanceWindowStart: parseInt(e.target.value) })}
                    className="w-full bg-surface-tertiary border border-border-secondary rounded px-2 py-1 text-sm text-content-primary">
                    {[...Array(24)].map((_, i) => (<option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>))}
                  </select>
                </div>
                <span className="text-content-secondary mt-4">{t('settings:updates.windowTo')}</span>
                <div className="flex-1">
                  <label className="block text-xs text-content-secondary mb-1">{t('settings:updates.endHour')}</label>
                  <select value={config?.maintenanceWindowEnd ?? 5}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => updateConfigMutation.mutate({ maintenanceWindowEnd: parseInt(e.target.value) })}
                    className="w-full bg-surface-tertiary border border-border-secondary rounded px-2 py-1 text-sm text-content-primary">
                    {[...Array(24)].map((_, i) => (<option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>))}
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-border-secondary pt-3">
              <div className="pr-4"><p className="text-content-primary text-sm">{t('settings:updates.runNowTitle')}</p><p className="text-content-secondary text-xs">{t('settings:updates.runNowHint')}</p></div>
              <button onClick={() => runAutoUpdates.mutate()} disabled={anyRunPending}
                className="flex items-center gap-1 px-3 py-1.5 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white text-sm disabled:opacity-50">
                <PlayIcon className="h-4 w-4" />{runAutoUpdates.isPending ? runAutoUpdates.progressLabel ?? t('settings:updates.running') : t('settings:updates.run')}
              </button>
            </div>
          </div>
        )}

        {/* Manual "update all": sits outside the master-switch block on purpose —
            it is the explicit manual gesture and must work with the master OFF. */}
        <UpdateAllRow pendingInstances={status?.pendingInstances ?? []} run={updateAll} disabled={anyRunPending} />

        <div className="border-t border-border pt-4">
          <p className="text-sm text-content-secondary mb-2">{t('settings:updates.notificationPrefs')}</p>
          <div className="space-y-2">
            {([
              { key: 'notifyOnAvailable' as const, label: t('settings:updates.notifyOnAvailable') },
              { key: 'notifyOnUpdate' as const, label: t('settings:updates.notifyOnUpdated') },
              { key: 'notifyOnFailure' as const, label: t('settings:updates.notifyOnFailure') },
            ]).map(({ key, label }) => (
              <label key={key} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={config?.[key] ?? true}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateConfigMutation.mutate({ [key]: e.target.checked })}
                  className="rounded bg-surface-tertiary border-border-secondary text-primary-500" />
                <span className="text-sm text-content-secondary">{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="border-t border-border pt-4 grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-content-secondary">{t('settings:updates.lastCheck')}</span><p className="text-content-primary">{formatDate(status?.config?.lastCheckAt)}</p></div>
          <div><span className="text-content-secondary">{t('settings:updates.lastUpdate')}</span><p className="text-content-primary">{formatDate(status?.config?.lastUpdateAt)}</p></div>
        </div>

        <div className="pt-4">
          <button onClick={() => checkNowMutation.mutate()} disabled={checkNowMutation.isPending}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
            {checkNowMutation.isPending ? (
              <><div className="animate-spin rounded-full h-4 w-4 border-t-2 border-b-2 border-white mr-2"></div>{t('settings:updates.checking')}</>
            ) : (
              <><PlayIcon className="h-4 w-4 mr-2" />{t('settings:updates.checkForUpdatesNow')}</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
