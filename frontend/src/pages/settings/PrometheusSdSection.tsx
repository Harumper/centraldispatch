// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation, Trans } from 'react-i18next';
import { settingsApi, traefikApi } from '../../services/api';
import type { AppSettings, TraefikInstance } from '../../types/models';
import CopyButton from '../../components/CopyButton';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
import { INPUT_CLASS_FORM } from '../../lib/ui';

// The API is only reachable through the UI's origin (nginx proxies /prometheus-sd and
// /metrics), so Prometheus scrapes the UI port, not a separate API port.
const uiPort = (): string => (window.location.port ? `:${window.location.port}` : '');

export default function PrometheusSdSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const [host, setHost] = useState('');

  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
  });
  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  useEffect(() => {
    if (appSettings) setHost(appSettings.metricsScrapeHost || '');
  }, [appSettings]);
  // Settings socle: the save is tied to the field — unsaved while it differs from what is stored
  const dirty = !!appSettings && host.trim() !== (appSettings.metricsScrapeHost || '');

  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ metricsScrapeHost: host.trim() || null }),
    onSuccess: () => {
      toast.success(t('settings:prometheusSd.saved'));
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('common:errors.saveFailed')),
  });

  const discovered = (instances || []).filter((i) => i.metricsPort).length;
  const scrapeTarget = `${host.trim() || '<host>'}${uiPort()}`;
  const sdUrl = `${window.location.protocol}//${scrapeTarget}/prometheus-sd`;
  // The API's scrape endpoints are token-gated (METRICS_TOKEN on the API side):
  // the same credentials block goes on this http_sd job and on the job that
  // scrapes the API's own /metrics.
  const snippet = `  - job_name: "traefik"
    http_sd_configs:
      - url: "${sdUrl}"
        refresh_interval: 30s
        authorization:
          credentials: "<METRICS_TOKEN>"

  - job_name: "centraldispatch"
    static_configs:
      - targets: ["${scrapeTarget}"]
    authorization:
      credentials: "<METRICS_TOKEN>"`;

  return (
    <SettingsSection title={t('settings:prometheusSd.title')} testId="prometheus"
      help={<Trans i18nKey="settings:prometheusSd.description" values={{ count: discovered }}
        components={{ code: <code className="text-content-primary" />, strong: <strong /> }} />}>
      <FormGrid>
        <FormRow id="prometheus-host" label={t('settings:prometheusSd.hostLabel')}>
          <input id="prometheus-host" type="text" value={host} onChange={(e) => setHost(e.target.value)} placeholder="10.0.20.10" className={`${INPUT_CLASS_FORM} font-mono max-w-sm`} />
        </FormRow>
        <FormRow id="prometheus-block" label={t('settings:prometheusSd.blockLabel')}
          hint={/* The placeholder carries angle brackets: escape it for the Trans HTML parser, then unescape for display. */
            <Trans i18nKey="settings:prometheusSd.afterAdd" values={{ token: '<METRICS_TOKEN>' }}
              tOptions={{ interpolation: { escapeValue: true } }} shouldUnescape components={{ code: <code /> }} />}>
          <div className="relative">
            <pre id="prometheus-block" className="bg-surface-tertiary border border-border rounded-lg p-3 pr-12 text-xs text-content-secondary overflow-x-auto whitespace-pre">{snippet}</pre>
            <div className="absolute top-1 right-1"><CopyButton text={snippet} label={t('settings:prometheusSd.copy')} successMessage={t('settings:prometheusSd.copied')} /></div>
          </div>
        </FormRow>
      </FormGrid>
      <SaveBar dirty={dirty} pending={save.isPending} onSave={() => save.mutate()} onReset={() => setHost(appSettings?.metricsScrapeHost || '')} />
    </SettingsSection>
  );
}
