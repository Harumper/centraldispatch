// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { settingsApi } from '../../services/api';
import type { AxiosError, AxiosResponse } from 'axios';
import type { AppSettings } from '../../types/models';
import { emptyForm, pickGroupFields, ALL_GROUPS, type FormState, type MaintGroup } from './maintenanceFields';
import CertSweepNow from './CertSweepNow';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import { isCron } from '../../lib/settingsValidation';

const inputClass = `${INPUT_CLASS_FORM} max-w-xs`;



interface SectionProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  /** The save bar, in the LAST shown section (one save for the groups this instance shows). */
  footer?: React.ReactNode;
  testId?: string;
}

/** Settings socle: each maintenance group is a SettingsSection with the label / control grid. */
function Section({ title, description, children, footer, testId }: SectionProps) {
  return (
    <SettingsSection title={title} help={description} testId={testId}>
      <FormGrid>{children}</FormGrid>
      {footer}
    </SettingsSection>
  );
}

interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}

/** A row of the grid — a real label for its control (`id`). */
function Field({ id, label, hint, error, children }: FieldProps) {
  return <FormRow id={id} label={label} hint={hint} error={error}>{children}</FormRow>;
}

export default function MaintenanceSection({ groups }: { groups?: MaintGroup[] }) {
  const { t } = useTranslation(['settings', 'common']);
  const shown: MaintGroup[] = groups ?? ALL_GROUPS;
  const show = (g: MaintGroup) => shown.includes(g);
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState | null>(null);
  const [dirty, setDirty] = useState(false);

  const { data: settings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });

  useEffect(() => {
    if (!settings || dirty) return;
    setForm(emptyForm(settings));
  }, [settings, dirty]);

  const saveMut = useMutation({
    mutationFn: (data: Partial<AppSettings>) => settingsApi.updateSettings(data as Record<string, unknown>),
    onSuccess: () => {
      toast.success(t('settings:maintenance.saved'));
      qc.invalidateQueries({ queryKey: ['app-settings'] });
      setDirty(false);
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || t('settings:maintenance.saveFailed')),
  });

  if (!form) return <div className="text-content-muted">{t('common:loading')}</div>;

  // The ONE save of this instance's groups sits in its LAST shown section (render order below)
  // The crons PRE-checked before a save (the server refuses an impossible one too): the backup's was the dangerous one
  const cronError = (g: MaintGroup, v: string) => (show(g) && !isCron(v) ? t('settings:maintenance.cronInvalid') : null);
  const backupCronError = cronError('backups', form.autoBackupSchedule);
  const certCronError = cronError('certs', form.certCheckSchedule);
  const lastShown = (['backups', 'localDns', 'certs', 'backendProbe', 'logs', 'emergency', 'health'] as MaintGroup[]).filter(show).pop();
  const bar = (
    <SaveBar dirty={dirty} pending={saveMut.isPending} disabled={!!(backupCronError || certCronError)} onSave={() => saveMut.mutate(pickGroupFields(form, shown))}
      onReset={() => { if (settings) { setForm(emptyForm(settings)); setDirty(false); } }} />
  );
  const footer = (g: MaintGroup) => (g === lastShown ? bar : undefined);
  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm({ ...form, [key]: value });
    setDirty(true);
  };

  return (
    <SettingsStack>
      {show('backups') && (
      <Section testId="maintenance-backups" footer={footer('backups')} title={t('settings:maintenance.backups.title')}
        description={t('settings:maintenance.backups.desc')}>
        <Field id="maint-backups-enabled" label={t('settings:maintenance.enabled')}>
          <label className="flex items-center gap-2 cursor-pointer pt-2">
            <input id="maint-backups-enabled" type="checkbox" checked={form.autoBackupEnabled}
              onChange={(e) => update('autoBackupEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.autoBackupEnabled ? t('settings:maintenance.on') : t('settings:maintenance.off')}</span>
          </label>
        </Field>
        <Field id="maint-backups-schedule" label={t('settings:maintenance.scheduleCron')} hint={t('settings:maintenance.backups.scheduleHint')} error={backupCronError}>
          <input id="maint-backups-schedule" type="text" value={form.autoBackupSchedule}
            onChange={(e) => update('autoBackupSchedule', e.target.value)}
            placeholder="0 2 * * *" className={inputClass} />
        </Field>
        <Field id="maint-backups-max" label={t('settings:maintenance.backups.maxSnapshots')} hint={t('settings:maintenance.backups.maxSnapshotsHint')}>
          <input id="maint-backups-max" type="number" min={1} max={1000} value={form.maxSnapshots}
            onChange={(e) => update('maxSnapshots', parseInt(e.target.value) || 10)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('localDns') && (
      <Section testId="maintenance-localDns" footer={footer('localDns')} title={t('settings:maintenance.localDns.title')}
        description={t('settings:maintenance.localDns.desc')}>
        <Field id="maint-localdns-enabled" label={t('settings:maintenance.enabled')}>
          <label className="flex items-center gap-2 cursor-pointer pt-2">
            <input id="maint-localdns-enabled" type="checkbox" checked={form.localDnsCheckEnabled}
              onChange={(e) => update('localDnsCheckEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.localDnsCheckEnabled ? t('settings:maintenance.on') : t('settings:maintenance.off')}</span>
          </label>
        </Field>
        <Field id="maint-localdns-schedule" label={t('settings:maintenance.scheduleCron')} hint={t('settings:maintenance.localDns.scheduleHint')}>
          <input id="maint-localdns-schedule" type="text" value={form.localDnsCheckSchedule}
            onChange={(e) => update('localDnsCheckSchedule', e.target.value)}
            placeholder="0 4 * * *" className={inputClass} />
        </Field>
      </Section>
      )}

      {show('certs') && (
      <Section testId="maintenance-certs" footer={footer('certs')} title={t('settings:maintenance.certs.title')}
        description={t('settings:maintenance.certs.desc')}>
        <Field id="maint-certs-enabled" label={t('settings:maintenance.enabled')}>
          <label className="flex items-center gap-2 cursor-pointer pt-2">
            <input id="maint-certs-enabled" type="checkbox" checked={form.certCheckEnabled}
              onChange={(e) => update('certCheckEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.certCheckEnabled ? t('settings:maintenance.on') : t('settings:maintenance.off')}</span>
          </label>
        </Field>
        <Field id="maint-certs-schedule" label={t('settings:maintenance.scheduleCron')} hint={t('settings:maintenance.certs.scheduleHint')} error={certCronError}>
          <input id="maint-certs-schedule" type="text" value={form.certCheckSchedule}
            onChange={(e) => update('certCheckSchedule', e.target.value)}
            placeholder="0 5 * * *" className={inputClass} />
        </Field>
        <Field id="maint-certs-warn" label={t('settings:maintenance.certs.warnDays')} hint={t('settings:maintenance.certs.warnDaysHint')}>
          <input id="maint-certs-warn" type="number" min={1} max={90} value={form.certExpiryWarnDays}
            onChange={(e) => update('certExpiryWarnDays', parseInt(e.target.value) || 14)}
            className={inputClass} />
        </Field>
        {/* Certificates top refonte lot 2: « run now » lives next to the sweep's schedule */}
        <CertSweepNow lastRunAt={settings?.certCheckLastRunAt} />
      </Section>
      )}

      {show('backendProbe') && (
      <Section testId="maintenance-backendProbe" footer={footer('backendProbe')} title={t('settings:maintenance.backendProbe.title')}
        description={t('settings:maintenance.backendProbe.desc')}>
        <Field id="maint-probe-enabled" label={t('settings:maintenance.enabled')} hint={t('settings:maintenance.backendProbe.scheduleHint')}>
          <label className="flex items-center gap-2 cursor-pointer pt-2">
            <input id="maint-probe-enabled" type="checkbox" checked={form.backendProbeEnabled} onChange={(e) => update('backendProbeEnabled', e.target.checked)}
              className="rounded border-border-secondary" data-testid="backend-probe-enabled" />
            <span className="text-sm text-content-primary">{form.backendProbeEnabled ? t('settings:maintenance.on') : t('settings:maintenance.off')}</span>
          </label>
        </Field>
        <Field id="maint-probe-fresh" label={t('settings:maintenance.backendProbe.freshDays')} hint={t('settings:maintenance.backendProbe.freshDaysHint')}>
          <input id="maint-probe-fresh" type="number" min={1} max={90} value={form.backendProbeFreshDays} data-testid="backend-probe-fresh-days"
            onChange={(e) => update('backendProbeFreshDays', parseInt(e.target.value) || 7)} className={inputClass} />
        </Field>
      </Section>
      )}

      {show('logs') && (
      <Section testId="maintenance-logs" footer={footer('logs')} title={t('settings:maintenance.logs.title')}
        description={t('settings:maintenance.logs.desc')}>
        <Field id="maint-logs-audit" label={t('settings:maintenance.logs.audit')}>
          <input id="maint-logs-audit" type="number" min={1} max={3650} value={form.auditLogRetentionDays}
            onChange={(e) => update('auditLogRetentionDays', parseInt(e.target.value) || 90)}
            className={inputClass} />
        </Field>
        <Field id="maint-logs-notif" label={t('settings:maintenance.logs.notif')}>
          <input id="maint-logs-notif" type="number" min={1} max={3650} value={form.notifLogRetentionDays}
            onChange={(e) => update('notifLogRetentionDays', parseInt(e.target.value) || 30)}
            className={inputClass} />
        </Field>
        <Field id="maint-logs-archived" label={t('settings:maintenance.logs.archived')} hint={t('settings:maintenance.logs.archivedHint')}>
          <input id="maint-logs-archived" type="number" min={1} max={3650} value={form.archivedServicePurgeDays}
            onChange={(e) => update('archivedServicePurgeDays', parseInt(e.target.value) || 30)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('emergency') && (
      <Section testId="maintenance-emergency" footer={footer('emergency')} title={t('settings:maintenance.emergency.title')}>
        <Field id="maint-emergency" label={t('settings:maintenance.emergency.duration')} hint={t('settings:maintenance.emergency.durationHint')}>
          <input id="maint-emergency" type="number" min={1} max={1440}
            value={Math.round(form.emergencyAccessDurationMs / 60_000)}
            onChange={(e) => update('emergencyAccessDurationMs', (parseInt(e.target.value) || 240) * 60_000)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('health') && (
      <Section testId="maintenance-health" footer={footer('health')} title={t('settings:maintenance.health.title')}>
        <Field id="maint-health" label={t('settings:maintenance.health.interval')} hint={t('settings:maintenance.health.intervalHint')}>
          <input id="maint-health" type="number" min={10} max={3600}
            value={form.globalHealthCheckIntervalSec}
            onChange={(e) => update('globalHealthCheckIntervalSec', parseInt(e.target.value) || 60)}
            className={inputClass} />
        </Field>
      </Section>
      )}

    </SettingsStack>
  );
}
