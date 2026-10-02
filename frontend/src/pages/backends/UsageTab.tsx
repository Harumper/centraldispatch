// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Backend, ServiceBackend } from '../../types/models';

interface UsageTabProps {
  backend: Backend;
}

export default function BackendUsageTab({ backend }: UsageTabProps) {
  const { t } = useTranslation('backends');
  const navigate = useNavigate();
  const junctions: ServiceBackend[] = backend.services || [];

  if (junctions.length === 0) {
    return (
      <div className="text-center py-12 bg-surface-tertiary rounded-lg">
        <p className="text-content-secondary">{t('usage.notAttached')}</p>
        <p className="text-content-muted text-sm mt-2">{t('usage.notAttachedHint')}</p>
      </div>
    );
  }

  return (
    <div>
      <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">
        {t('usage.usedBy', { count: junctions.length })}
      </h2>
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full">
          <thead className="bg-surface-tertiary">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('usage.table.service')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('usage.table.port')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('usage.table.protocol')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('usage.table.weight')}</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('usage.table.health')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface-secondary">
            {junctions.map((j) => (
              <tr key={j.id} className="hover:bg-surface-tertiary cursor-pointer"
                onClick={() => j.service && navigate(`/services/${j.service.id}`)}>
                <td className="px-4 py-3 text-sm text-content-primary">{j.service?.name || '—'}</td>
                <td className="px-4 py-3 text-sm font-mono text-content-primary">{j.port}</td>
                <td className="px-4 py-3 text-sm text-content-secondary">{j.protocol}</td>
                <td className="px-4 py-3 text-sm text-content-secondary">{j.weight}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded ${
                    j.healthy ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                  }`}>
                    <span className={`w-2 h-2 rounded-full ${j.healthy ? 'bg-green-400' : 'bg-red-400'}`} />
                    {j.healthy ? t('usage.table.healthy') : t('usage.table.unhealthy')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
