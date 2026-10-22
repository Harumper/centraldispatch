// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings › DNS › Local zones — the local DNS monitoring (scheduled re-check of every locally resolved domain), on
 * the settings socle: a switch, the cron (pre-checked: lib/settingsValidation — a well-formed but impossible cron would
 * be accepted and the job silently disabled), and ITS save bar. The payload is the historical one, unchanged:
 * pickGroupFields(form, ['localDns']) → { localDnsCheckEnabled, localDnsCheckSchedule }.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import type { AxiosError, AxiosResponse } from 'axios';
import { settingsApi } from '../../services/api';
import type { AppSettings } from '../../types/models';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import { isCron } from '../../lib/settingsValidation';
import { emptyForm, pickGroupFields, type FormState } from './maintenanceFields';

const SWITCH = "relative w-11 h-6 rounded-full bg-surface-tertiary border border-border-secondary transition-colors peer-checked:bg-primary-600 after:content-[''] after:absolute after:top-[0.125rem] after:left-[0.125rem] after:h-[1.125rem] after:w-[1.125rem] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5";

export default function LocalDnsMonitoringSection() {
  const { t } = useTranslation(['settings', 'common']);
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState | null>(null);
  const [dirty, setDirty] = useState(false);
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data) });
  useEffect(() => { if (settings && !dirty) setForm(emptyForm(settings)); }, [settings, dirty]);
  const saveMut = useMutation({
    mutationFn: (data: Partial<AppSettings>) => settingsApi.updateSettings(data as Record<string, unknown>),
    onSuccess: () => { toast.success(t('settings:maintenance.saved')); qc.invalidateQueries({ queryKey: ['app-settings'] }); setDirty(false); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('settings:maintenance.saveFailed')),
  });
  if (!form) return <p className="text-sm text-content-muted">{t('common:loading')}</p>;
  const update = <K extends keyof FormState>(k: K, v: FormState[K]) => { setForm({ ...form, [k]: v }); setDirty(true); };
  const cronError = isCron(form.localDnsCheckSchedule) ? null : t('settings:maintenance.cronInvalid');

  return (
    <SettingsSection title={t('settings:maintenance.localDns.title')} help={t('settings:maintenance.localDns.desc')} testId="local-dns-monitoring">
      <FormGrid>
        <FormRow id="local-dns-enabled" label={t('settings:maintenance.enabled')}>
          <label className="inline-flex items-center gap-3 cursor-pointer pt-1.5">
            <input id="local-dns-enabled" type="checkbox" role="switch" className="sr-only peer" checked={form.localDnsCheckEnabled}
              onChange={(e) => update('localDnsCheckEnabled', e.target.checked)} />
            <span className={SWITCH} aria-hidden="true" />
            <span className="text-sm text-content-primary">{form.localDnsCheckEnabled ? t('settings:maintenance.on') : t('settings:maintenance.off')}</span>
          </label>
        </FormRow>
        <FormRow id="local-dns-schedule" label={t('settings:maintenance.scheduleCron')} hint={t('settings:maintenance.localDns.scheduleHint')} error={cronError}>
          <input id="local-dns-schedule" type="text" value={form.localDnsCheckSchedule} placeholder="0 4 * * *" aria-invalid={!!cronError || undefined}
            onChange={(e) => update('localDnsCheckSchedule', e.target.value)} className={`${INPUT_CLASS_FORM} font-mono max-w-xs`} />
        </FormRow>
      </FormGrid>
      <SaveBar dirty={dirty} pending={saveMut.isPending} disabled={!!cronError} onSave={() => saveMut.mutate(pickGroupFields(form, ['localDns']))}
        onReset={() => { if (settings) { setForm(emptyForm(settings)); setDirty(false); } }} />
    </SettingsSection>
  );
}
