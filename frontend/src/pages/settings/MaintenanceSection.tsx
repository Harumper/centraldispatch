// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { settingsApi } from '../../services/api';
import {
  ArchiveBoxIcon, ClockIcon, BoltIcon, ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import type { AppSettings } from '../../types/models';
import { emptyForm, pickGroupFields, ALL_GROUPS, type FormState, type MaintGroup } from './maintenanceFields';

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-3 py-2 text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';



interface SectionProps {
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  description?: string;
  children: React.ReactNode;
}

function Section({ title, Icon, description, children }: SectionProps) {
  return (
    <div className="space-y-4 p-6 bg-surface-tertiary/30 border border-border rounded-xl">
      <div className="flex items-center gap-3">
        <Icon className="h-5 w-5 text-primary-400" />
        <div>
          <h3 className="text-base font-semibold text-content-primary">{title}</h3>
          {description && <p className="text-xs text-content-secondary mt-0.5">{description}</p>}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  children: React.ReactNode;
}

function Field({ label, hint, children }: FieldProps) {
  return (
    <div>
      <label className="block text-sm text-content-secondary mb-1">{label}</label>
      {children}
      {hint && <p className="text-xs text-content-muted mt-1">{hint}</p>}
    </div>
  );
}


export default function MaintenanceSection({ groups }: { groups?: MaintGroup[] }) {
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
      toast.success('Settings saved');
      qc.invalidateQueries({ queryKey: ['app-settings'] });
      setDirty(false);
    },
    onError: (e: AxiosError<{ error?: string }>) =>
      toast.error(e.response?.data?.error || 'Failed to save'),
  });

  if (!form) return <div className="text-content-muted">Loading…</div>;

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm({ ...form, [key]: value });
    setDirty(true);
  };

  return (
    <div className="space-y-6">
      {show('backups') && (
      <Section title="Snapshots / Backups" Icon={ArchiveBoxIcon}
        description="Scheduled snapshot creation and retention policy.">
        <Field label="Enabled">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.autoBackupEnabled}
              onChange={(e) => update('autoBackupEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.autoBackupEnabled ? 'On' : 'Off'}</span>
          </label>
        </Field>
        <Field label="Schedule (cron)" hint="Default: daily at 2 AM. e.g. '0 2 * * *' or '0 */6 * * *'.">
          <input type="text" value={form.autoBackupSchedule}
            onChange={(e) => update('autoBackupSchedule', e.target.value)}
            placeholder="0 2 * * *" className={inputClass} />
        </Field>
        <Field label="Maximum snapshots" hint="Older snapshots are pruned beyond this count.">
          <input type="number" min={1} max={1000} value={form.maxSnapshots}
            onChange={(e) => update('maxSnapshots', parseInt(e.target.value) || 10)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('localDns') && (
      <Section title="Local DNS surveillance" Icon={BoltIcon}
        description="Re-checks every locally resolved domain: TXT blocker still published, no public cascade of its sub-domains, Technitium reachable. Notifies once per failure (Local DNS events).">
        <Field label="Enabled">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.localDnsCheckEnabled}
              onChange={(e) => update('localDnsCheckEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.localDnsCheckEnabled ? 'On' : 'Off'}</span>
          </label>
        </Field>
        <Field label="Schedule (cron)" hint="Default: daily at 4 AM.">
          <input type="text" value={form.localDnsCheckSchedule}
            onChange={(e) => update('localDnsCheckSchedule', e.target.value)}
            placeholder="0 4 * * *" className={inputClass} />
        </Field>
      </Section>
      )}

      {show('certs') && (
      <Section title="Certificate sweep" Icon={ShieldCheckIcon}
        description="Probes the certificate really served by each Let's Encrypt domain: expiry, Traefik's default (self-signed) certificate when none was obtained, staging CA. Shown on the canvas and the dashboard; notifies once per transition (Certificate events).">
        <Field label="Enabled">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.certCheckEnabled}
              onChange={(e) => update('certCheckEnabled', e.target.checked)}
              className="rounded border-border-secondary" />
            <span className="text-sm text-content-primary">{form.certCheckEnabled ? 'On' : 'Off'}</span>
          </label>
        </Field>
        <Field label="Schedule (cron)" hint="Default: daily at 5 AM.">
          <input type="text" value={form.certCheckSchedule}
            onChange={(e) => update('certCheckSchedule', e.target.value)}
            placeholder="0 5 * * *" className={inputClass} />
        </Field>
        <Field label="Warn when expiring within (days)" hint="Let's Encrypt renews at 30 days left; 14 leaves time to react if renewal keeps failing.">
          <input type="number" min={1} max={90} value={form.certExpiryWarnDays}
            onChange={(e) => update('certExpiryWarnDays', parseInt(e.target.value) || 14)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('logs') && (
      <Section title="Log retention" Icon={ClockIcon}
        description="How long the system keeps logs and archived records before purging. Applied by the daily cleanup job (notification retention also covers container-update and error logs).">
        <Field label="Audit logs (days)">
          <input type="number" min={1} max={3650} value={form.auditLogRetentionDays}
            onChange={(e) => update('auditLogRetentionDays', parseInt(e.target.value) || 90)}
            className={inputClass} />
        </Field>
        <Field label="Notification logs (days)">
          <input type="number" min={1} max={3650} value={form.notifLogRetentionDays}
            onChange={(e) => update('notifLogRetentionDays', parseInt(e.target.value) || 30)}
            className={inputClass} />
        </Field>
        <Field label="Archived services purge (days)" hint="Soft-deleted services are hard-deleted after this period.">
          <input type="number" min={1} max={3650} value={form.archivedServicePurgeDays}
            onChange={(e) => update('archivedServicePurgeDays', parseInt(e.target.value) || 30)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('emergency') && (
      <Section title="Emergency access" Icon={BoltIcon}>
        <Field label="Emergency access duration (minutes)" hint="How long the emergency account stays enabled after 'enable-emergency' is run on the server.">
          <input type="number" min={1} max={1440}
            value={Math.round(form.emergencyAccessDurationMs / 60_000)}
            onChange={(e) => update('emergencyAccessDurationMs', (parseInt(e.target.value) || 240) * 60_000)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      {show('health') && (
      <Section title="Health checks" Icon={BoltIcon}>
        <Field label="Global health-check interval (sec)" hint="Default interval for services without their own health-check interval.">
          <input type="number" min={10} max={3600}
            value={form.globalHealthCheckIntervalSec}
            onChange={(e) => update('globalHealthCheckIntervalSec', parseInt(e.target.value) || 60)}
            className={inputClass} />
        </Field>
      </Section>
      )}

      <div className="flex justify-end gap-2 sticky bottom-4 bg-surface-secondary/95 backdrop-blur-sm p-3 rounded-xl border border-border shadow-lg">
        <button
          type="button"
          onClick={() => { if (settings) { setForm(emptyForm(settings)); setDirty(false); } }}
          disabled={!dirty}
          className="px-4 py-2 text-sm text-content-secondary hover:text-content-primary disabled:opacity-50"
        >Reset</button>
        <button
          type="button"
          onClick={() => saveMut.mutate(pickGroupFields(form, shown))}
          disabled={!dirty || saveMut.isPending}
          className="px-4 py-2 text-sm bg-primary-600 hover:bg-primary-500 text-white rounded-lg disabled:opacity-50"
        >{saveMut.isPending ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
