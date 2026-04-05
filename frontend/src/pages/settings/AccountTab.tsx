import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../../stores/authStore';

export default function AccountTab() {
  const { t } = useTranslation(['settings']);
  const { user } = useAuthStore();

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">{t('settings:account.accountInfo')}</h3>
        <p className="text-xs text-gray-500 mb-4">{t('settings:account.managedByKeycloak')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">{t('settings:account.name')}</p>
            <p className="text-white font-medium">{user?.name || user?.username || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">{t('settings:account.email')}</p>
            <p className="text-white font-medium truncate">{user?.email || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">{t('settings:account.role')}</p>
            <p className="text-white font-medium">{user?.role || 'N/A'}</p>
          </div>
          <div className="p-4 bg-gray-900/50 rounded-lg">
            <p className="text-xs text-gray-400 mb-1">{t('settings:account.userId')}</p>
            <p className="text-white font-mono text-xs truncate">{user?.id || 'N/A'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
