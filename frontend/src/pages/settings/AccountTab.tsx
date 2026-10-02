// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';

export default function AccountTab() {
  const { t } = useTranslation(['settings']);
  const { user } = useAuthStore();

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:account.accountInfo')}</h3>
        <p className="text-xs text-content-muted mb-4">{t('settings:account.managedByKeycloak')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:account.name')}</p>
            <p className="text-content-primary font-medium">{user?.name || user?.username || 'N/A'}</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:account.email')}</p>
            <p className="text-content-primary font-medium truncate">{user?.email || 'N/A'}</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:account.role')}</p>
            <p className="text-content-primary font-medium">{user?.role || 'N/A'}</p>
          </div>
          <div className="p-4 bg-surface-tertiary rounded-lg">
            <p className="text-xs text-content-secondary mb-1">{t('settings:account.userId')}</p>
            <p className="text-content-primary font-mono text-xs truncate">{user?.id || 'N/A'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
