// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { useTranslation, Trans } from 'react-i18next';
import { ClipboardDocumentIcon, SignalIcon } from '@heroicons/react/24/outline';
import { settingsApi, traefikApi } from '../../services/api';
import type { AppSettings, TraefikInstance } from '../../types/models';

// The API is only reachable through the UI's origin (nginx proxies /prometheus-sd and
// /metrics), so Prometheus scrapes the UI port, not a separate API port.
const uiPort = (): string => (window.location.port ? `:${window.location.port}` : '');
const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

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

  const copy = () => {
    navigator.clipboard.writeText(snippet);
    toast.success(t('settings:prometheusSd.copied'));
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
        <SignalIcon className="h-4 w-4" /> {t('settings:prometheusSd.title')}
      </h3>
      <div className="bg-surface-secondary border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs text-content-muted">
          <Trans i18nKey="settings:prometheusSd.description" values={{ count: discovered }}
            components={{ code: <code className="text-content-secondary" />, strong: <strong /> }} />
        </p>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-xs text-content-secondary mb-1">
              {t('settings:prometheusSd.hostLabel')}
            </label>
            <input
              type="text" value={host} onChange={(e) => setHost(e.target.value)}
              placeholder="10.0.20.10" className={inputClass}
            />
          </div>
          <button
            type="button" onClick={() => save.mutate()} disabled={save.isPending}
            className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white whitespace-nowrap"
          >
            {save.isPending ? t('common:saving') : t('common:save')}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs text-content-secondary">{t('settings:prometheusSd.blockLabel')}</label>
            <button type="button" onClick={copy}
              className="text-xs text-primary-400 hover:text-primary-300 flex items-center gap-1">
              <ClipboardDocumentIcon className="h-4 w-4" /> {t('settings:prometheusSd.copy')}
            </button>
          </div>
          <pre className="bg-surface-tertiary border border-border rounded-lg p-3 text-xs text-content-secondary overflow-x-auto whitespace-pre">{snippet}</pre>
          <p className="text-xs text-content-muted mt-1">
            {/* The placeholder carries angle brackets: escape it for the Trans HTML parser, then unescape for display. */}
            <Trans i18nKey="settings:prometheusSd.afterAdd" values={{ token: '<METRICS_TOKEN>' }}
              tOptions={{ interpolation: { escapeValue: true } }} shouldUnescape components={{ code: <code /> }} />
          </p>
        </div>
      </div>
    </div>
  );
}
