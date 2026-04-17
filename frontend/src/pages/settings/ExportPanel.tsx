import { useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { importApi } from '../../services/api';
import type { ExportFilters } from '../../services/api';
import type { TraefikInstance } from '../../types';

type ExportFormat = 'yaml' | 'json' | 'csv';

interface Props {
  traefikInstances?: TraefikInstance[];
}

async function runExport(format: ExportFormat, filters: ExportFilters): Promise<void> {
  const res = format === 'json'
    ? await importApi.exportJson(filters)
    : format === 'csv'
      ? await importApi.exportCsv(filters)
      : await importApi.export(filters);
  const mime = format === 'json' ? 'application/json' : format === 'csv' ? 'text/csv' : 'text/yaml';
  const body = format === 'json' ? JSON.stringify(res.data, null, 2) : (res.data as string);
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `centraldispatch-${new Date().toISOString().split('T')[0]}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

const selectClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-3 py-2 text-content-primary focus:ring-2 focus:ring-primary-500 text-sm';
const inputClass = selectClass;

export default function ExportPanel({ traefikInstances }: Props) {
  const [filters, setFilters] = useState<ExportFilters>({});

  const handleExport = async (format: ExportFormat): Promise<void> => {
    try {
      await runExport(format, filters);
      toast.success(`Exported as ${format.toUpperCase()}`);
    } catch {
      toast.error('Export failed');
    }
  };

  const set = (k: keyof ExportFilters) => (v: string) => setFilters({ ...filters, [k]: v || undefined });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs text-content-secondary mb-1">Traefik instance</label>
          <select value={filters.traefikId || ''} onChange={e => set('traefikId')(e.target.value)} className={selectClass}>
            <option value="">All instances</option>
            {traefikInstances?.map(t => <option key={t.id} value={t.id}>{t.name} ({t.role})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">Environment</label>
          <select value={filters.environment || ''} onChange={e => set('environment')(e.target.value)} className={selectClass}>
            <option value="">Any</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
            <option value="testing">Testing</option>
          </select>
        </div>
        <div>
          <label className="block text-xs text-content-secondary mb-1">Tag (exact match)</label>
          <input type="text" value={filters.tag || ''} onChange={e => set('tag')(e.target.value)}
            placeholder="api, backend, ..." className={inputClass} />
        </div>
      </div>
      <div className="flex gap-3 flex-wrap">
        <button onClick={() => handleExport('yaml')}
          className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-500 text-content-primary rounded-lg transition-colors">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Export YAML
        </button>
        <button onClick={() => handleExport('json')}
          className="flex items-center px-4 py-2 bg-surface-tertiary border border-border hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Export JSON
        </button>
        <button onClick={() => handleExport('csv')}
          className="flex items-center px-4 py-2 bg-surface-tertiary border border-border hover:bg-surface-tertiary/80 text-content-primary rounded-lg transition-colors">
          <ArrowDownTrayIcon className="h-4 w-4 mr-2" />Export CSV
        </button>
      </div>
    </div>
  );
}
