// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon } from '@heroicons/react/24/outline';
import StatTiles from '../../components/settings/StatTiles';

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
    <div className="rounded-lg border border-border bg-surface-secondary p-4 space-y-4" data-testid="import-preview">
      <h3 className="text-sm font-semibold text-content-primary">{t('settings:importExport.preview')}</h3>
      <StatTiles items={[
        { key: 'domains', label: t('settings:importExport.domainsToCreate'), value: result.summary?.domainsCreated || 0 },
        { key: 'services', label: t('settings:importExport.servicesToCreate'), value: result.summary?.servicesCreated || 0, tone: 'success' },
        { key: 'routes', label: t('settings:importExport.routesToCreate'), value: result.summary?.routesCreated || result.details?.routes?.length || 0 },
        { key: 'skipped', label: t('settings:importExport.skipped'), value: result.summary?.skipped || 0, tone: (result.summary?.skipped || 0) > 0 ? 'warning' : 'neutral' },
      ]} />

      {result.details?.domains && result.details.domains.length > 0 && (
        <Section title={t('settings:general.domains')}>
          {result.details.domains.map((d, i) => (
            <div key={i} className="flex items-center text-sm">
              {d.wouldCreate || d.created
                ? <CheckCircleIcon className="h-4 w-4 text-success mr-2" />
                : <ExclamationTriangleIcon className="h-4 w-4 text-warning mr-2" />}
              <span className="text-content-primary">{d.name}</span>
              {d.isLocal && <span className="ml-2 px-2 py-0.5 badge-info text-xs rounded">LOCAL</span>}
              {d.existing && <span className="ml-2 text-content-muted text-xs">{t('settings:importExport.existing')}</span>}
            </div>
          ))}
        </Section>
      )}

      {result.details?.routes && result.details.routes.length > 0 && (
        <Section title={t('settings:general.routes')} scrollable>
          {result.details.routes.map((r, i) => (
            <div key={i} className="flex items-center text-sm">
              <CheckCircleIcon className="h-4 w-4 text-success mr-2" />
              <span className="text-content-primary">{r.domain}</span>
              <span className="text-content-muted mx-2">&rarr;</span>
              <span className="text-content-secondary font-mono text-xs">{r.target}</span>
            </div>
          ))}
        </Section>
      )}

      {result.details?.errors && result.details.errors.length > 0 && (
        <Section title={t('settings:importExport.errors')} titleColor="text-danger">
          {result.details.errors.map((e, i) => (
            <div key={i} className="flex items-center text-sm">
              <XCircleIcon className="h-4 w-4 text-danger mr-2" />
              <span className="text-danger">{e.name}: {e.error}</span>
            </div>
          ))}
        </Section>
      )}

      <button onClick={onClose} className="text-sm text-content-secondary hover:text-content-primary">{t('settings:importExport.closePreview')}</button>
    </div>
  );
}

function Section({ title, children, scrollable, titleColor }: { title: string; children: React.ReactNode; scrollable?: boolean; titleColor?: string }) {
  return (
    <div>
      <h4 className={`text-sm ${titleColor || 'text-content-secondary'} mb-2`}>{title}</h4>
      <div className={`space-y-1${scrollable ? ' max-h-40 overflow-y-auto' : ''}`}>{children}</div>
    </div>
  );
}
