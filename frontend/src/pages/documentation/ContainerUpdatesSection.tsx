// SPDX-License-Identifier: AGPL-3.0-or-later
import { ChevronRightIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';
import { Alert } from './DocHelpers';

export default function ContainerUpdatesSection() {
  const { t } = useTranslation(['docs']);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-content-primary mb-2">{t('docs:containerUpdates.title')}</h2>
        <p className="text-content-secondary">{t('docs:containerUpdates.subtitle')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:containerUpdates.updateWorkflow')}</h3>
        <div className="flex items-center gap-2 text-sm flex-wrap mb-4">
          <span className="px-2 py-1 bg-blue-500/20 text-blue-300 rounded">{t('docs:containerUpdates.stepPreflight')}</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-info rounded">{t('docs:containerUpdates.stepPull')}</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-warning rounded">{t('docs:containerUpdates.stepStop')}</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-danger rounded">{t('docs:containerUpdates.stepRemove')}</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-success rounded">{t('docs:containerUpdates.stepDeploy')}</span>
          <ChevronRightIcon className="h-4 w-4 text-content-muted" />
          <span className="px-2 py-1 badge-success rounded">{t('docs:containerUpdates.stepVerify')}</span>
        </div>
        <div className="space-y-2 text-sm text-content-secondary">
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">1.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepPreflight')}</strong> — {t('docs:containerUpdates.stepPreflightDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">2.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepPull')}</strong> — {t('docs:containerUpdates.stepPullDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">3.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepStop')}</strong> — {t('docs:containerUpdates.stepStopDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">4.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepRemove')}</strong> — {t('docs:containerUpdates.stepRemoveDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">5.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepDeploy')}</strong> — {t('docs:containerUpdates.stepDeployDesc')}</span>
          </div>
          <div className="flex items-start gap-2">
            <span className="text-link font-bold">6.</span>
            <span><strong className="text-neutral">{t('docs:containerUpdates.stepVerify')}</strong> — {t('docs:containerUpdates.stepVerifyDesc')}</span>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:containerUpdates.rollback')}</h3>
        <p className="text-neutral">{t('docs:containerUpdates.rollbackDesc')}</p>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-content-primary mb-3">{t('docs:containerUpdates.maintenanceWindows')}</h3>
        <p className="text-neutral mb-3">{t('docs:containerUpdates.maintenanceWindowsDesc')}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-surface-secondary rounded-lg p-3 border border-border">
            <div className="text-sm font-medium text-neutral">{t('docs:containerUpdates.startHour')}</div>
            <div className="text-xs text-content-muted">{t('docs:containerUpdates.startHourDesc')}</div>
          </div>
          <div className="bg-surface-secondary rounded-lg p-3 border border-border">
            <div className="text-sm font-medium text-neutral">{t('docs:containerUpdates.endHour')}</div>
            <div className="text-xs text-content-muted">{t('docs:containerUpdates.endHourDesc')}</div>
          </div>
        </div>
      </div>

      <Alert type="info">{t('docs:containerUpdates.alertAutoUpdate')}</Alert>
    </div>
  );
}
