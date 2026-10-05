// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { importApi } from '../../services/api';
import { DocumentTextIcon, ArrowUpTrayIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import type { TraefikInstance } from '../../types';
import DiffPreview, { type DiffResult } from './DiffPreview';
import ImportPreview, { type PreviewResult } from './ImportPreview';

interface Props {
  traefikInstances?: TraefikInstance[];
}

type ConfigFormat = 'yaml' | 'json';

function detectFormat(config: string): ConfigFormat {
  const trimmed = config.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  return 'yaml';
}

export default function ImportPanel({ traefikInstances }: Props) {
  const { t } = useTranslation(['settings']);
  const queryClient = useQueryClient();
  const [config, setConfig] = useState('');
  const [selectedTraefik, setSelectedTraefik] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [diff, setDiff] = useState<DiffResult | null>(null);

  const previewMut = useMutation({
    mutationFn: () => {
      const fmt = detectFormat(config);
      return fmt === 'json'
        ? importApi.previewJson(config, selectedTraefik || null)
        : importApi.preview(config, selectedTraefik || null);
    },
    onSuccess: (res: AxiosResponse<PreviewResult>) => { setPreview(res.data); setDiff(null); toast.success(t('settings:importExport.previewGenerated')); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('settings:importExport.previewFailed')),
  });

  const diffMut = useMutation({
    mutationFn: () => importApi.diff(config),
    onSuccess: (res: AxiosResponse<DiffResult>) => { setDiff(res.data); setPreview(null); toast.success(t('settings:importExport.diffGenerated')); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('settings:importExport.diffFailed')),
  });

  const importMut = useMutation({
    mutationFn: () => {
      const fmt = detectFormat(config);
      return fmt === 'json'
        ? importApi.importJson(config, selectedTraefik || null)
        : importApi.import(config, selectedTraefik || null);
    },
    onSuccess: (res: AxiosResponse<{ summary: { routesCreated: number } }>) => {
      toast.success(t('settings:importExport.importSuccess', { count: res.data.summary.routesCreated }));
      setPreview(null); setDiff(null); setConfig('');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('settings:importExport.importFailed')),
  });

  const disabled = !config.trim();

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-2">{t('settings:importExport.instanceOptional')}</label>
        <select value={selectedTraefik} onChange={e => setSelectedTraefik(e.target.value)}
          className="w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500">
          <option value="">{t('settings:importExport.allInstances')}</option>
          {traefikInstances?.map(t => <option key={t.id} value={t.id}>{t.name} ({t.role})</option>)}
        </select>
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-2">{t('settings:importExport.configLabel')}</label>
        <textarea value={config} onChange={e => setConfig(e.target.value)} rows={10}
          placeholder={t('settings:importExport.configPlaceholder')}
          className="w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-3 text-content-primary font-mono text-sm focus:ring-2 focus:ring-primary-500 placeholder-content-muted" />
      </div>

      <div className="flex gap-3 flex-wrap">
        <button onClick={() => previewMut.mutate()} disabled={disabled || previewMut.isPending}
          className="flex items-center px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          <DocumentTextIcon className="h-4 w-4 mr-2" />{previewMut.isPending ? t('settings:importExport.analyzing') : t('settings:importExport.preview')}
        </button>
        <button onClick={() => diffMut.mutate()} disabled={disabled || diffMut.isPending}
          className="flex items-center px-4 py-2 bg-surface-tertiary hover:bg-surface-tertiary disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          <DocumentTextIcon className="h-4 w-4 mr-2" />{diffMut.isPending ? t('settings:importExport.comparing') : t('settings:importExport.diffVsCurrent')}
        </button>
        <button onClick={() => importMut.mutate()} disabled={disabled || importMut.isPending}
          className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
          <ArrowUpTrayIcon className="h-4 w-4 mr-2" />{importMut.isPending ? t('settings:importExport.importing') : t('settings:importExport.import')}
        </button>
      </div>

      {preview && <ImportPreview result={preview} onClose={() => setPreview(null)} />}
      {diff && <DiffPreview diff={diff} onClose={() => setDiff(null)} />}
    </div>
  );
}
