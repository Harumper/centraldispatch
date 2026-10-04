// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline';

/** Danger-zone tab of the instance page — presentational only (Q3). */
export default function InstanceDangerZone({ hasDomains, onDelete }: { hasDomains: boolean; onDelete: () => void }) {
  const { t } = useTranslation(['containers', 'common']);
  return (
  <div>
    <div className="flex items-center gap-2 mb-4">
      <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
      <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
    </div>
    <div className="border border-red-500/20 rounded-lg p-5">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-content-secondary">{t('containers:deleteInstance')}</p>
          <p className="text-xs text-content-muted mt-0.5">
            {hasDomains ? t('containers:danger.detachDomainsFirst') : t('containers:danger.deleteDescription')}
          </p>
        </div>
        <button onClick={onDelete} disabled={hasDomains}
          className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          <TrashIcon className="h-4 w-4" /> {t('containers:deleteInstance')}
        </button>
      </div>
    </div>
  </div>
  );
}
