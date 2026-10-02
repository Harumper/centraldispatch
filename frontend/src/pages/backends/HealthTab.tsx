// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { Backend } from '../../types/models';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { formatDateTime } from '../../utils/formatDate';
import { reachabilityClasses } from '../../lib/backendReachability';

interface HealthTabProps {
  backend: Backend;
  onCheck: () => void;
  isChecking?: boolean;
}

export default function BackendHealthTab({ backend, onCheck, isChecking }: HealthTabProps) {
  const { t } = useTranslation('backends');
  const rc = reachabilityClasses(backend);
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider">{t('health.hostReachability')}</h2>
        <button onClick={onCheck} disabled={isChecking}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
          {isChecking ? t('button.checking') : t('button.checkNow')}
        </button>
      </div>

      <div className="p-6 bg-surface-tertiary rounded-lg">
        <div className="flex items-center gap-4 mb-4">
          <span className={`w-4 h-4 rounded-full ${rc.dot}`} />
          <div>
            <p className="text-lg font-semibold text-content-primary">
              {t(rc.labelKey)}
            </p>
            <p className="text-sm text-content-muted">
              {rc.state === 'unchecked' ? t('health.uncheckedHint') : `${t('health.lastChecked')}: ${formatDateTime(backend.lastCheckedAt)}`}
            </p>
          </div>
        </div>
        {backend.lastError && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg">
            <p className="text-xs text-red-300 font-medium mb-1">{t('health.lastError')}</p>
            <p className="text-sm text-red-400 font-mono">{backend.lastError}</p>
          </div>
        )}
      </div>

      <p className="text-xs text-content-muted">
        {t('health.description')}
      </p>
    </div>
  );
}
