// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon } from '@heroicons/react/24/outline';

interface PreviewDomain { name: string; wouldCreate?: boolean; created?: boolean; isLocal?: boolean; existing?: boolean; }
interface PreviewRoute { domain: string; target: string; }
interface PreviewError { name: string; error: string; }

export interface PreviewResult {
  summary?: { domainsCreated?: number; servicesCreated?: number; routesCreated?: number; skipped?: number };
  details?: { domains?: PreviewDomain[]; routes?: PreviewRoute[]; errors?: PreviewError[] };
}

export default function ImportPreview({ result, onClose }: { result: PreviewResult; onClose: () => void }) {
  const { t } = useTranslation(['settings']);
  return (
    <div className="bg-surface-tertiary/50 rounded-lg p-4 border border-border-secondary">
      <h3 className="text-content-primary font-medium mb-3">{t('settings:importExport.preview')}</h3>
      <div className="grid grid-cols-4 gap-3 mb-4">
        <Stat label={t('settings:importExport.domainsToCreate')} value={result.summary?.domainsCreated || 0} color="text-blue-400" />
        <Stat label={t('settings:importExport.servicesToCreate')} value={result.summary?.servicesCreated || 0} color="text-green-400" />
        <Stat label={t('settings:importExport.routesToCreate')} value={result.summary?.routesCreated || result.details?.routes?.length || 0} color="text-purple-400" />
        <Stat label={t('settings:importExport.skipped')} value={result.summary?.skipped || 0} color="text-yellow-400" />
      </div>

      {result.details?.domains && result.details.domains.length > 0 && (
        <Section title={t('settings:general.domains')}>
          {result.details.domains.map((d, i) => (
            <div key={i} className="flex items-center text-sm">
              {d.wouldCreate || d.created
                ? <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
                : <ExclamationTriangleIcon className="h-4 w-4 text-yellow-400 mr-2" />}
              <span className="text-content-primary">{d.name}</span>
              {d.isLocal && <span className="ml-2 px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs rounded">LOCAL</span>}
              {d.existing && <span className="ml-2 text-content-muted text-xs">{t('settings:importExport.existing')}</span>}
            </div>
          ))}
        </Section>
      )}

      {result.details?.routes && result.details.routes.length > 0 && (
        <Section title={t('settings:general.routes')} scrollable>
          {result.details.routes.map((r, i) => (
            <div key={i} className="flex items-center text-sm">
              <CheckCircleIcon className="h-4 w-4 text-green-400 mr-2" />
              <span className="text-content-primary">{r.domain}</span>
              <span className="text-content-muted mx-2">&rarr;</span>
              <span className="text-content-secondary font-mono text-xs">{r.target}</span>
            </div>
          ))}
        </Section>
      )}

      {result.details?.errors && result.details.errors.length > 0 && (
        <Section title={t('settings:importExport.errors')} titleColor="text-red-400">
          {result.details.errors.map((e, i) => (
            <div key={i} className="flex items-center text-sm">
              <XCircleIcon className="h-4 w-4 text-red-400 mr-2" />
              <span className="text-red-300">{e.name}: {e.error}</span>
            </div>
          ))}
        </Section>
      )}

      <button onClick={onClose} className="mt-3 text-sm text-content-secondary hover:text-content-primary">{t('settings:importExport.closePreview')}</button>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-surface-tertiary rounded p-3 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-content-secondary">{label}</div>
    </div>
  );
}

function Section({ title, children, scrollable, titleColor }: { title: string; children: React.ReactNode; scrollable?: boolean; titleColor?: string }) {
  return (
    <div className="mb-3">
      <h4 className={`text-sm ${titleColor || 'text-content-secondary'} mb-2`}>{title}</h4>
      <div className={`space-y-1${scrollable ? ' max-h-40 overflow-y-auto' : ''}`}>{children}</div>
    </div>
  );
}
