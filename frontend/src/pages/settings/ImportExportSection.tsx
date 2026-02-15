import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { importApi, traefikApi } from '../../services/api';
import {
  ArrowUpTrayIcon,
  ArrowDownTrayIcon,
  DocumentTextIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  XCircleIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';

interface PreviewDomain {
  name: string;
  wouldCreate?: boolean;
  created?: boolean;
  isLocal?: boolean;
  existing?: boolean;
}

interface PreviewRoute {
  domain: string;
  target: string;
}

interface PreviewError {
  name: string;
  error: string;
}

interface PreviewResult {
  summary?: {
    domainsCreated?: number;
    servicesCreated?: number;
    routesCreated?: number;
    skipped?: number;
  };
  details?: {
    domains?: PreviewDomain[];
    routes?: PreviewRoute[];
    errors?: PreviewError[];
  };
}

interface ImportResult {
  summary: { routesCreated: number };
}

export default function ImportExportSection() {
  const queryClient = useQueryClient();
  const [yamlConfig, setYamlConfig] = useState<string>('');
  const [selectedTraefik, setSelectedTraefik] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null);
  const [showPreview, setShowPreview] = useState<boolean>(false);

  const { data: traefikInstances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });

  const previewMutation = useMutation({
    mutationFn: () => importApi.preview(yamlConfig, selectedTraefik || null),
    onSuccess: (res: AxiosResponse<PreviewResult>) => {
      setPreviewResult(res.data);
      setShowPreview(true);
      toast.success('Preview generated');
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || 'Preview failed'),
  });

  const importMutation = useMutation({
    mutationFn: () => importApi.import(yamlConfig, selectedTraefik || null),
    onSuccess: (res: AxiosResponse<ImportResult>) => {
      toast.success(`Import successful: ${res.data.summary.routesCreated} routes created`);
      setPreviewResult(null);
      setShowPreview(false);
      setYamlConfig('');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (err: AxiosError<{ error?: string }>) => toast.error(err.response?.data?.error || 'Import failed'),
  });

  const handleExport = async (): Promise<void> => {
    try {
      const res = await importApi.export(selectedTraefik || null);
      const blob = new Blob([res.data as string], { type: 'text/yaml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `traefik-config-${new Date().toISOString().split('T')[0]}.yaml`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Configuration exported');
    } catch {
      toast.error('Export failed');
    }
  };

  return (
    <div className="bg-gray-800 rounded-xl p-6 border border-gray-700 mb-6">
      <h2 className="text-lg font-semibold text-white mb-4 flex items-center">
        <DocumentTextIcon className="h-5 w-5 mr-2" />Import / Export YAML
      </h2>

      <div className="mb-4">
        <label className="block text-sm text-gray-400 mb-2">Instance Traefik (optionnel)</label>
        <select value={selectedTraefik}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSelectedTraefik(e.target.value)}
          className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white focus:ring-2 focus:ring-primary-500">
          <option value="">Toutes les instances</option>
          {traefikInstances?.map((t) => (<option key={t.id} value={t.id}>{t.name} ({t.role})</option>))}
        </select>
      </div>

      <div className="mb-4">
        <label className="block text-sm text-gray-400 mb-2">Configuration YAML</label>
        <textarea value={yamlConfig}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setYamlConfig(e.target.value)}
          placeholder={`# Exemple de configuration:\nmy-app:\n  domain: app.example.com\n  target: http://10.0.0.10:3000\n\nmy-api:\n  domain: api.example.com\n  target: https://10.0.0.10:8443\n  option: insecureTransport`}
          rows={10}
          className="w-full bg-gray-700 border border-gray-600 rounded-lg px-4 py-3 text-white font-mono text-sm focus:ring-2 focus:ring-primary-500 placeholder-gray-500" />
      </div>

      <div className="flex gap-3 mb-4">
        <button onClick={() => previewMutation.mutate()} disabled={!yamlConfig.trim() || previewMutation.isPending}
          className="flex items-center px-4 py-2 bg-gray-600 hover:bg-gray-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors">
          <DocumentTextIcon className="h-4 w-4 mr-2" />{previewMutation.isPending ? 'Analyse...' : 'Previsualiser'}
        </button>
        <button onClick={() => importMutation.mutate()} disabled={!yamlConfig.trim() || importMutation.isPending}
          className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg transition-colors">
          <ArrowUpTrayIcon className="h-4 w-4 mr-2" />{importMutation.isPending ? 'Import...' : 'Importer'}
        </button>
        <button onClick={handleExport}
          className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-500 text-white rounded-lg transition-colors ml-auto">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Exporter
        </button>
      </div>

      {showPreview && previewResult && (
        <div className="bg-gray-700/50 rounded-lg p-4 border border-gray-600">
          <h3 className="text-white font-medium mb-3">Previsualisation</h3>
          <div className="grid grid-cols-4 gap-3 mb-4">
            <div className="bg-gray-700 rounded p-3 text-center">
              <div className="text-2xl font-bold text-blue-400">{previewResult.summary?.domainsCreated || 0}</div>
              <div className="text-xs text-gray-400">Domaines a creer</div>
            </div>
            <div className="bg-gray-700 rounded p-3 text-center">
              <div className="text-2xl font-bold text-green-400">{previewResult.summary?.servicesCreated || 0}</div>
              <div className="text-xs text-gray-400">Services a creer</div>
            </div>
            <div className="bg-gray-700 rounded p-3 text-center">
              <div className="text-2xl font-bold text-purple-400">{previewResult.summary?.routesCreated || previewResult.details?.routes?.length || 0}</div>
              <div className="text-xs text-gray-400">Routes a creer</div>
            </div>
            <div className="bg-gray-700 rounded p-3 text-center">
              <div className="text-2xl font-bold text-yellow-400">{previewResult.summary?.skipped || 0}</div>
              <div className="text-xs text-gray-400">Ignorees</div>
            </div>
          </div>

          {previewResult.details?.domains && previewResult.details.domains.length > 0 && (
            <div className="mb-3">
              <h4 className="text-sm text-gray-400 mb-2">Domaines</h4>
              <div className="space-y-1">
                {previewResult.details.domains.map((d, i) => (
                  <div key={i} className="flex items-center text-sm">
                    {d.wouldCreate || d.created ? <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" /> : <ExclamationTriangleIcon className="h-4 w-4 text-yellow-400 mr-2" />}
                    <span className="text-white">{d.name}</span>
                    {d.isLocal && <span className="ml-2 px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs rounded">LOCAL</span>}
                    {d.existing && <span className="ml-2 text-gray-500 text-xs">existant</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewResult.details?.routes && previewResult.details.routes.length > 0 && (
            <div className="mb-3">
              <h4 className="text-sm text-gray-400 mb-2">Routes</h4>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {previewResult.details.routes.map((r, i) => (
                  <div key={i} className="flex items-center text-sm">
                    <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
                    <span className="text-white">{r.domain}</span>
                    <span className="text-gray-500 mx-2">&rarr;</span>
                    <span className="text-gray-400 font-mono text-xs">{r.target}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewResult.details?.errors && previewResult.details.errors.length > 0 && (
            <div>
              <h4 className="text-sm text-red-400 mb-2">Erreurs</h4>
              <div className="space-y-1">
                {previewResult.details.errors.map((e, i) => (
                  <div key={i} className="flex items-center text-sm">
                    <XCircleIcon className="h-4 w-4 text-red-400 mr-2" />
                    <span className="text-red-300">{e.name}: {e.error}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button onClick={() => setShowPreview(false)} className="mt-3 text-sm text-gray-400 hover:text-white">
            Fermer la previsualisation
          </button>
        </div>
      )}
    </div>
  );
}
