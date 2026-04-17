import { useState } from 'react';
import toast from 'react-hot-toast';
import { XMarkIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { importApi } from '../services/api';
import type { ExportFilters, ExportDetail } from '../services/api';
import type { TraefikInstance } from '../types';
import { useFocusTrap } from '../hooks/useFocusTrap';

type ExportFormat = 'yaml' | 'json' | 'csv';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  traefikInstances?: TraefikInstance[];
  /** If present, force domainId filter and hide instance filter (used from DomainDetail). */
  lockedDomain?: { id: string; name: string };
  /** Base filename before date+ext. Defaults to "centraldispatch". */
  filenameBase?: string;
  /** Hide the filter section (instance/tag/env) — for single-domain export. */
  hideFilters?: boolean;
}

const FORMATS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: 'yaml', label: 'YAML', desc: 'Config lisible, réimportable' },
  { id: 'json', label: 'JSON', desc: 'Structuré, pour tooling' },
  { id: 'csv', label: 'CSV', desc: 'Excel / Google Sheets' },
];

const DETAILS: { id: ExportDetail; label: string; desc: string }[] = [
  { id: 'minimal', label: 'Minimal', desc: 'domaine + cible uniquement' },
  { id: 'standard', label: 'Standard', desc: 'routes, service, tags, environnement' },
  { id: 'full', label: 'Complet', desc: 'toutes les métadonnées (TLS, certs, backends...)' },
];

async function downloadExport(format: ExportFormat, filters: ExportFilters, filenameBase: string): Promise<void> {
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
  a.download = `${filenameBase}-${new Date().toISOString().split('T')[0]}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ExportModal({ isOpen, onClose, traefikInstances, lockedDomain, filenameBase = 'centraldispatch', hideFilters }: Props) {
  const [format, setFormat] = useState<ExportFormat>('yaml');
  const [detail, setDetail] = useState<ExportDetail>('standard');
  const [traefikId, setTraefikId] = useState('');
  const [environment, setEnvironment] = useState('');
  const [tag, setTag] = useState('');
  const [loading, setLoading] = useState(false);

  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen, onClose);
  if (!isOpen) return null;

  const handleExport = async () => {
    setLoading(true);
    try {
      const filters: ExportFilters = {
        detail,
        domainId: lockedDomain?.id,
        traefikId: traefikId || undefined,
        environment: environment || undefined,
        tag: tag || undefined,
      };
      const base = lockedDomain ? lockedDomain.name : filenameBase;
      await downloadExport(format, filters, base);
      toast.success(`Exporté en ${format.toUpperCase()} (${detail})`);
      onClose();
    } catch {
      toast.error('Échec de l\'export');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true"
        className="bg-surface-secondary rounded-xl border border-border shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-border">
          <h3 className="text-lg font-semibold text-content-primary flex items-center">
            <ArrowDownTrayIcon className="h-5 w-5 mr-2" />
            {lockedDomain ? `Exporter ${lockedDomain.name}` : 'Exporter la configuration'}
          </h3>
          <button onClick={onClose} className="text-content-secondary hover:text-content-primary" aria-label="Close">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <PillGroup label="Format" options={FORMATS} value={format} onChange={setFormat} />
          <PillGroup label="Niveau de détail" options={DETAILS} value={detail} onChange={setDetail} />

          {!hideFilters && (
            <div className="space-y-3 pt-2 border-t border-border">
              <label className="block text-sm font-medium text-content-secondary">Filtres (optionnels)</label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Select label="Instance" value={traefikId} onChange={setTraefikId}>
                  <option value="">Toutes</option>
                  {traefikInstances?.map(t => <option key={t.id} value={t.id}>{t.name} ({t.role})</option>)}
                </Select>
                <Select label="Environnement" value={environment} onChange={setEnvironment}>
                  <option value="">Tous</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                  <option value="testing">Testing</option>
                </Select>
                <TextInput label="Tag" value={tag} onChange={setTag} placeholder="api" />
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-3 p-6 border-t border-border">
          <button onClick={onClose}
            className="px-4 py-2 text-content-secondary hover:text-content-primary transition-colors">
            Annuler
          </button>
          <button onClick={handleExport} disabled={loading}
            className="flex items-center px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary text-content-primary rounded-lg transition-colors">
            <ArrowDownTrayIcon className="h-4 w-4 mr-2" />
            {loading ? 'Export…' : `Exporter en ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}

interface PillOption<T extends string> { id: T; label: string; desc: string; }
function PillGroup<T extends string>({ label, options, value, onChange }: {
  label: string; options: PillOption<T>[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-content-secondary mb-2">{label}</label>
      <div className="grid grid-cols-3 gap-2">
        {options.map(o => (
          <button key={o.id} type="button" onClick={() => onChange(o.id)}
            className={`p-3 rounded-lg border text-left transition-colors ${
              value === o.id
                ? 'bg-primary-600/20 border-primary-500 text-content-primary'
                : 'bg-surface-tertiary border-border-secondary text-content-secondary hover:border-border hover:text-content-primary'
            }`}>
            <div className="font-medium text-sm">{o.label}</div>
            <div className="text-xs mt-0.5 opacity-80">{o.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm focus:ring-2 focus:ring-primary-500';

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs text-content-secondary mb-1">{label}</label>
      <select value={value} onChange={e => onChange(e.target.value)} className={inputClass}>{children}</select>
    </div>
  );
}

function TextInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className="block text-xs text-content-secondary mb-1">{label}</label>
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className={inputClass} />
    </div>
  );
}
