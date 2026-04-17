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

  const handleExport = async (format: 'yaml' | 'json' = 'yaml'): Promise<void> => {
    try {
      const res = format === 'json'
        ? await importApi.exportJson(selectedTraefik || null)
        : await importApi.export(selectedTraefik || null);
      const mime = format === 'json' ? 'application/json' : 'text/yaml';
      const body = format === 'json' ? JSON.stringify(res.data, null, 2) : (res.data as string);
      const blob = new Blob([body], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `centraldispatch-${new Date().toISOString().split('T')[0]}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Configuration exported as ${format.toUpperCase()}`);
    } catch {
      toast.error('Export failed');
    }
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
        <DocumentTextIcon className="h-5 w-5 mr-2" />Import / Export YAML
      </h2>

      <div className="mb-4">
        <label className="block text-sm text-content-secondary mb-2">Traefik Instance (optional)</label>
        <select value={selectedTraefik}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSelectedTraefik(e.target.value)}
          className="w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500">
          <option value="">All instances</option>
          {traefikInstances?.map((t) => (<option key={t.id} value={t.id}>{t.name} ({t.role})</option>))}
        </select>
      </div>

      <div className="mb-4">
        <label className="block text-sm text-content-secondary mb-2">Configuration YAML</label>
        <textarea value={yamlConfig}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setYamlConfig(e.target.value)}
          placeholder={`# Example configuration:\nmy-app:\n  domain: app.example.com\n  target: http://10.0.0.10:3000\n\nmy-api:\n  domain: api.example.com\n  target: https://10.0.0.10:8443\n  option: insecureTransport`}
          rows={10}
          className="w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-3 text-content-primary font-mono text-sm focus:ring-2 focus:ring-primary-500 placeholder-content-muted" />
      </div>

      <div className="flex gap-3 mb-4">
        <button onClick={() => previewMutation.mutate()} disabled={!yamlConfig.trim() || previewMutation.isPending}
          className="flex items-center px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          <DocumentTextIcon className="h-4 w-4 mr-2" />{previewMutation.isPending ? 'Analyzing...' : 'Preview'}
        </button>
        <button onClick={() => importMutation.mutate()} disabled={!yamlConfig.trim() || importMutation.isPending}
          className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          <ArrowUpTrayIcon className="h-4 w-4 mr-2" />{importMutation.isPending ? 'Importing...' : 'Import'}
        </button>
        <button onClick={() => handleExport('yaml')}
          className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-500 text-content-primary rounded-lg transition-colors ml-auto">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Export YAML
        </button>
        <button onClick={() => handleExport('json')}
          className="flex items-center px-4 py-2 bg-surface-tertiary border border-border hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Export JSON
        </button>
      </div>

      {showPreview && previewResult && (
        <div className="bg-surface-tertiary/50 rounded-lg p-4 border border-border-secondary">
          <h3 className="text-content-primary font-medium mb-3">Preview</h3>
          <div className="grid grid-cols-4 gap-3 mb-4">
            <div className="bg-surface-tertiary rounded p-3 text-center">
              <div className="text-2xl font-bold text-blue-400">{previewResult.summary?.domainsCreated || 0}</div>
              <div className="text-xs text-content-secondary">Domains to create</div>
            </div>
            <div className="bg-surface-tertiary rounded p-3 text-center">
              <div className="text-2xl font-bold text-green-400">{previewResult.summary?.servicesCreated || 0}</div>
              <div className="text-xs text-content-secondary">Services to create</div>
            </div>
            <div className="bg-surface-tertiary rounded p-3 text-center">
              <div className="text-2xl font-bold text-purple-400">{previewResult.summary?.routesCreated || previewResult.details?.routes?.length || 0}</div>
              <div className="text-xs text-content-secondary">Routes to create</div>
            </div>
            <div className="bg-surface-tertiary rounded p-3 text-center">
              <div className="text-2xl font-bold text-yellow-400">{previewResult.summary?.skipped || 0}</div>
              <div className="text-xs text-content-secondary">Skipped</div>
            </div>
          </div>

          {previewResult.details?.domains && previewResult.details.domains.length > 0 && (
            <div className="mb-3">
              <h4 className="text-sm text-content-secondary mb-2">Domains</h4>
              <div className="space-y-1">
                {previewResult.details.domains.map((d, i) => (
                  <div key={i} className="flex items-center text-sm">
                    {d.wouldCreate || d.created ? <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" /> : <ExclamationTriangleIcon className="h-4 w-4 text-yellow-400 mr-2" />}
                    <span className="text-content-primary">{d.name}</span>
                    {d.isLocal && <span className="ml-2 px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs rounded">LOCAL</span>}
                    {d.existing && <span className="ml-2 text-content-muted text-xs">existing</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewResult.details?.routes && previewResult.details.routes.length > 0 && (
            <div className="mb-3">
              <h4 className="text-sm text-content-secondary mb-2">Routes</h4>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {previewResult.details.routes.map((r, i) => (
                  <div key={i} className="flex items-center text-sm">
                    <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
                    <span className="text-content-primary">{r.domain}</span>
                    <span className="text-content-muted mx-2">&rarr;</span>
                    <span className="text-content-secondary font-mono text-xs">{r.target}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewResult.details?.errors && previewResult.details.errors.length > 0 && (
            <div>
              <h4 className="text-sm text-red-400 mb-2">Errors</h4>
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

          <button onClick={() => setShowPreview(false)} className="mt-3 text-sm text-content-secondary hover:text-content-primary">
            Close preview
          </button>
        </div>
      )}
    </div>
  );
}
