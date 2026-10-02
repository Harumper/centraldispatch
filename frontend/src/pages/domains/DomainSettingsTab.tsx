// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { ExclamationTriangleIcon, TrashIcon } from '@heroicons/react/24/outline';

interface DomainSettingsTabProps {
  onDelete: () => void;
}

export default function DomainSettingsTab({ onDelete }: DomainSettingsTabProps) {
  const { t } = useTranslation(['domains', 'common']);

  return (
    <div className="space-y-8">
      {/* Danger Zone */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
          <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
        </div>
        <div className="border border-red-500/20 rounded-lg p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-content-secondary">{t('domains:settings.deleteDomain')}</p>
              <p className="text-xs text-content-muted mt-0.5">
                {t('domains:settings.deleteDescription')}
              </p>
            </div>
            <button onClick={onDelete}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
              <TrashIcon className="h-4 w-4" /> {t('domains:settings.deleteDomain')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
