// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings socle — a ONE-field maintenance setting on its own view (Access › Emergency access, Monitoring › Health
 * checks): a SettingsSection, the label / control grid, ITS save bar. The model and the payload are MaintenanceSection's,
 * unchanged: emptyForm(settings) then pickGroupFields(form, [group]) — { emergencyAccessDurationMs } or
 * { globalHealthCheckIntervalSec }, never another section's fields.
 */
import { useEffect, useState, type ReactNode } from 'react';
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
import { emptyForm, pickGroupFields, type FormState } from './maintenanceFields';

type Group = 'emergency' | 'health';

export default function MaintenanceGroupSection({ group, extra }: { group: Group; extra?: ReactNode }) {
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
  const id = `maintenance-${group}`;

  return (
    <SettingsSection title={t(`settings:maintenance.${group}.title`)} help={t(`settings:maintenance.${group}.help`)} testId={id}>
      <FormGrid>
        {group === 'emergency' ? (
          <FormRow id={id} label={t('settings:maintenance.emergency.duration')} hint={t('settings:maintenance.emergency.durationHint')}>
            <input id={id} type="number" min={1} max={1440} value={Math.round(form.emergencyAccessDurationMs / 60_000)}
              onChange={(e) => update('emergencyAccessDurationMs', (parseInt(e.target.value) || 240) * 60_000)} className={`${INPUT_CLASS_FORM} max-w-[10rem]`} />
          </FormRow>
        ) : (
          <FormRow id={id} label={t('settings:maintenance.health.interval')} hint={t('settings:maintenance.health.intervalHint')}>
            <input id={id} type="number" min={10} max={3600} value={form.globalHealthCheckIntervalSec}
              onChange={(e) => update('globalHealthCheckIntervalSec', parseInt(e.target.value) || 60)} className={`${INPUT_CLASS_FORM} max-w-[10rem]`} />
          </FormRow>
        )}
      </FormGrid>
      {extra}
      <SaveBar dirty={dirty} pending={saveMut.isPending} onSave={() => saveMut.mutate(pickGroupFields(form, [group]))}
        onReset={() => { if (settings) { setForm(emptyForm(settings)); setDirty(false); } }} />
    </SettingsSection>
  );
}
