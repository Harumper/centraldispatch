// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › System › Container updates — on the settings socle: four sections (checking · automatic updates · manual
 * update · notifications), the label / control grid, the shared switch, tokens. Each control still saves ON CHANGE,
 * through the same route and the same one-field payload (containerUpdatesApi.updateConfig({ <field> })) — no save bar:
 * there is nothing to batch.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { PlayIcon } from '@heroicons/react/24/outline';
import { containerUpdatesApi } from '../../services/api';
import type { ContainerUpdateConfig } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';
import { formatDate } from '../../utils/formatDate';
import { useAutoUpdatesRun } from './useAutoUpdatesRun';
import UpdateAllRow from './UpdateAllRow';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SettingSwitch from '../../components/settings/SettingSwitch';
import StatTiles from '../../components/settings/StatTiles';
import { BTN_PRIMARY, INPUT_CLASS_FORM } from '../../lib/ui';

interface SchedulePreset { value: string; label: string }
interface UpdateStatusResponse { config?: ContainerUpdateConfig; pendingUpdates?: number; pendingInstances?: Array<{ instanceId: string; instanceName: string }> }
interface CheckAllResponse { checked: number; updates: unknown[] }
const HOURS = [...Array(24)].map((_, i) => i);

export default function ContainerUpdatesSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const { data: config, isLoading } = useQuery<ContainerUpdateConfig>({ queryKey: ['container-update-config'], queryFn: () => containerUpdatesApi.getConfig().then((r: AxiosResponse) => r.data) });
  const { data: status } = useQuery<UpdateStatusResponse>({ queryKey: ['container-update-status'], queryFn: () => containerUpdatesApi.getStatus().then((r: AxiosResponse) => r.data) });
  const { data: schedules } = useQuery<SchedulePreset[]>({ queryKey: ['container-update-schedules'], queryFn: () => containerUpdatesApi.getSchedules().then((r: AxiosResponse) => r.data) });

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
      toast.success(updates.length > 0 ? t('settings:updates.foundUpdates', { count: updates.length }) : t('settings:updates.allUpToDate', { count: checked }));
      queryClient.invalidateQueries({ queryKey: ['container-update-status'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || t('settings:updates.checkFailed')),
  });
  const runAutoUpdates = useAutoUpdatesRun('opt-in');
  const updateAll = useAutoUpdatesRun('all-available');
  const anyRunPending = runAutoUpdates.isPending || updateAll.isPending;
  const save = (data: Partial<ContainerUpdateConfig>) => updateConfigMutation.mutate(data);
  const busy = updateConfigMutation.isPending;

  if (isLoading) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;

  return (
    <SettingsStack>
      <SettingsSection title={t('settings:updates.containerAutoUpdates')} testId="updates-checking"
        help={config?.enabled ? t('settings:updates.checkingEnabled') : t('settings:updates.checkingDisabled')}
        actions={<div className="flex flex-wrap items-center gap-2">
          {!!status?.pendingUpdates && <span className="text-xs px-2 py-0.5 rounded badge-warning" data-testid="updates-pending">{t('settings:updates.updatesAvailable', { count: status.pendingUpdates })}</span>}
          <button type="button" onClick={() => checkNowMutation.mutate()} disabled={checkNowMutation.isPending} className={`${BTN_PRIMARY} text-sm inline-flex items-center gap-2`}>
            <PlayIcon className="h-4 w-4" />{checkNowMutation.isPending ? t('settings:updates.checking') : t('settings:updates.checkForUpdatesNow')}
          </button>
        </div>}>
        <FormGrid>
          <FormRow id="updates-enabled" label={t('settings:updates.enableCheckingTitle')} hint={t('settings:updates.enableCheckingHint')}>
            <SettingSwitch id="updates-enabled" checked={!!config?.enabled} disabled={busy} onChange={() => save({ enabled: !config?.enabled })} />
          </FormRow>
          <FormRow id="updates-schedule" label={t('settings:updates.checkSchedule')}>
            <select id="updates-schedule" value={config?.checkSchedule || '0 */6 * * *'} disabled={busy}
              onChange={(e) => save({ checkSchedule: e.target.value })} className={`${INPUT_CLASS_FORM} max-w-sm`}>
              {schedules?.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}
            </select>
          </FormRow>
        </FormGrid>
        <StatTiles items={[
          { key: 'last-check', label: t('settings:updates.lastCheck'), value: <span className="text-base">{formatDate(status?.config?.lastCheckAt)}</span> },
          { key: 'last-update', label: t('settings:updates.lastUpdate'), value: <span className="text-base">{formatDate(status?.config?.lastUpdateAt)}</span> },
        ]} />
      </SettingsSection>

      <SettingsSection title={t('settings:updates.masterSwitch')} help={t('settings:updates.masterSwitchHint')} testId="updates-auto"
        actions={<SettingSwitch id="updates-auto" checked={!!config?.autoUpdate} disabled={busy} onChange={() => save({ autoUpdate: !config?.autoUpdate })} testId="updates-auto-switch" />}>
        {config?.autoUpdate && (
          <FormGrid>
            <FormRow id="updates-window" label={t('settings:updates.maintenanceWindow')} hint={t('settings:updates.maintenanceWindowHint')}>
              <SettingSwitch id="updates-window" checked={!!config.maintenanceWindowEnabled} disabled={busy} onChange={() => save({ maintenanceWindowEnabled: !config.maintenanceWindowEnabled })} />
            </FormRow>
            {config.maintenanceWindowEnabled && (
              <FormRow id="updates-window-start" label={t('settings:updates.windowRange')}>
                <div className="flex flex-wrap items-center gap-2">
                  <select id="updates-window-start" aria-label={t('settings:updates.startHour')} value={config.maintenanceWindowStart ?? 2}
                    onChange={(e) => save({ maintenanceWindowStart: parseInt(e.target.value) })} className={`${INPUT_CLASS_FORM} w-auto`}>
                    {HOURS.map((i) => (<option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>))}
                  </select>
                  <span className="text-sm text-content-secondary">{t('settings:updates.windowTo')}</span>
                  <select aria-label={t('settings:updates.endHour')} value={config.maintenanceWindowEnd ?? 5}
                    onChange={(e) => save({ maintenanceWindowEnd: parseInt(e.target.value) })} className={`${INPUT_CLASS_FORM} w-auto`}>
                    {HOURS.map((i) => (<option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>))}
                  </select>
                </div>
              </FormRow>
            )}
            <FormRow id="updates-run" label={t('settings:updates.runNowTitle')} hint={t('settings:updates.runNowHint')}>
              <button id="updates-run" type="button" onClick={() => runAutoUpdates.mutate()} disabled={anyRunPending} className={`${BTN_PRIMARY} text-sm inline-flex items-center gap-1`}>
                <PlayIcon className="h-4 w-4" />{runAutoUpdates.isPending ? runAutoUpdates.progressLabel ?? t('settings:updates.running') : t('settings:updates.run')}
              </button>
            </FormRow>
          </FormGrid>
        )}
      </SettingsSection>

      {/* Manual « update all »: outside the master switch on purpose — the explicit gesture works with the master OFF */}
      <SettingsSection title={t('settings:updates.updateAllTitle')} testId="updates-manual">
        <UpdateAllRow pendingInstances={status?.pendingInstances ?? []} run={updateAll} disabled={anyRunPending} />
      </SettingsSection>

      <SettingsSection title={t('settings:updates.notificationPrefs')} testId="updates-notifications">
        <div className="space-y-2">
          {([
            { key: 'notifyOnAvailable' as const, label: t('settings:updates.notifyOnAvailable') },
            { key: 'notifyOnUpdate' as const, label: t('settings:updates.notifyOnUpdated') },
            { key: 'notifyOnFailure' as const, label: t('settings:updates.notifyOnFailure') },
          ]).map(({ key, label }) => (
            <label key={key} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={config?.[key] ?? true} onChange={(e) => save({ [key]: e.target.checked })}
                className="h-4 w-4 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
              <span className="text-sm text-content-primary">{label}</span>
            </label>
          ))}
        </div>
      </SettingsSection>
    </SettingsStack>
  );
}
