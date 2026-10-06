// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { Backend } from '../../types/models';
import { TrashIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import Gate from '../../components/Gate';

interface AdvancedTabProps {
  backend: Backend;
  onDelete: () => void;
  isDeleting?: boolean;
  /** Remote backend: deleted from the VPN tab (its access is revoked first). */
  onOpenVpn?: () => void;
}

export default function BackendAdvancedTab({ backend, onDelete, isDeleting, onOpenVpn }: AdvancedTabProps) {
  const { t } = useTranslation('backends');
  const usageCount = backend.services?.length || 0;
  const canDelete = usageCount === 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('advanced.dangerZone')}</h2>
        <div className="p-6 bg-red-500/5 border border-red-500/30 rounded-lg">
          <div className="flex items-start gap-3 mb-4">
            <ExclamationTriangleIcon className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-content-primary font-medium">{t('advanced.deleteTitle')}</p>
              <p className="text-sm text-content-secondary mt-1">
                {t('advanced.deleteDescription')}
              </p>
            </div>
          </div>
          {!canDelete && (
            <div className="mb-4 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
              <p className="text-sm text-yellow-400">
                {t('advanced.stillInUse', { count: usageCount })}
              </p>
            </div>
          )}
          {backend.meshNodeId ? (
            <p className="text-sm text-content-secondary" data-testid="remote-delete-hint">
              {t('advanced.remoteDelete')}{' '}
              {onOpenVpn && <button type="button" className="underline text-primary-400" onClick={onOpenVpn}>{t('advanced.openVpnTab')}</button>}
            </p>
          ) : (
          <Gate permission="backends:delete">
            <button onClick={onDelete} disabled={!canDelete || isDeleting}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg text-white disabled:opacity-50 disabled:cursor-not-allowed">
              <TrashIcon className="h-4 w-4" />
              {isDeleting ? t('button.deleting') : t('button.deleteBackend')}
            </button>
          </Gate>
          )}
        </div>
      </div>
    </div>
  );
}
