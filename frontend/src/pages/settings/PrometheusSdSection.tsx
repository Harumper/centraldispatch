import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ClipboardDocumentIcon, SignalIcon } from '@heroicons/react/24/outline';
import { settingsApi, traefikApi } from '../../services/api';
import type { AppSettings, TraefikInstance } from '../../types/models';

const API_PORT = 23000; // host port of the API exposing /prometheus-sd
const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

export default function PrometheusSdSection() {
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
      toast.success('Host de scrape enregistré');
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || 'Échec de l\'enregistrement'),
  });

  const discovered = (instances || []).filter((i) => i.metricsPort).length;
  const sdUrl = `http://${host.trim() || '<host>'}:${API_PORT}/prometheus-sd`;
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
      - targets: ["${host.trim() || '<host>'}:${API_PORT}"]
    authorization:
      credentials: "<METRICS_TOKEN>"`;

  const copy = () => {
    navigator.clipboard.writeText(snippet);
    toast.success('Bloc copié');
  };

  return (
    <div>
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
        <SignalIcon className="h-4 w-4" /> Auto-découverte Prometheus (Traefik)
      </h3>
      <div className="bg-surface-secondary border border-border rounded-xl p-5 space-y-4">
        <p className="text-xs text-content-muted">
          Avec ce bloc <code className="text-content-secondary">http_sd</code> ajouté
          <strong> une seule fois</strong> à <code>prometheus.yml</code>, toute instance Traefik
          ayant un <code>metricsPort</code> apparaît automatiquement dans Prometheus — sans
          ré-éditer le fichier. {discovered} instance(s) actuellement découvrable(s).
        </p>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label className="block text-xs text-content-secondary mb-1">
              Host de scrape (IP de l&apos;hôte Docker, joignable par Prometheus)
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
            {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs text-content-secondary">Bloc pour prometheus.yml</label>
            <button type="button" onClick={copy}
              className="text-xs text-primary-400 hover:text-primary-300 flex items-center gap-1">
              <ClipboardDocumentIcon className="h-4 w-4" /> Copier
            </button>
          </div>
          <pre className="bg-surface-tertiary border border-border rounded-lg p-3 text-xs text-content-secondary overflow-x-auto whitespace-pre">{snippet}</pre>
          <p className="text-xs text-content-muted mt-1">
            Après ajout : recharge Prometheus (<code>POST /-/reload</code> ou redémarrage).
            Remplace <code>&lt;METRICS_TOKEN&gt;</code> par la valeur de <code>METRICS_TOKEN</code> définie
            côté API (sans token ni <code>METRICS_PUBLIC=true</code>, les endpoints répondent 403).
          </p>
        </div>
      </div>
    </div>
  );
}
