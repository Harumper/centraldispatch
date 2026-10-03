// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { authApi } from '../../services/api';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { useAuthStore } from '../../stores/authStore';
import PasswordChangeForm from './PasswordChangeForm';

export default function AccountTab() {
  const { t } = useTranslation(['settings']);
  const { user } = useAuthStore();
  const { data: providers } = useQuery({ queryKey: ['auth-providers'], queryFn: authApi.providers, staleTime: 60_000 });
  const localOff = providers?.local === false;
  // No password controls that lead nowhere: a local password is useless while local auth is off.
  const local = user?.hasLocalPassword === true && !localOff;
  // Why there is no password form: local auth off, emergency account, Keycloak account, or none at all.
  const kind = local ? 'local' : user?.hasLocalPassword && localOff ? 'localDisabled' : user?.emergencyAccess ? 'emergency' : user?.hasKeycloak ? 'keycloak' : 'none';

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:account.accountInfo')}</h3>
        <p className="text-xs text-content-muted mb-4">{t(`settings:account.kind.${kind}`)}</p>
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

      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('settings:account.password')}</h3>
        {local ? (
          <>
            {user?.mustChangePassword && (
              <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300 max-w-md">
                <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
                <span>{t('settings:account.mustChangeBanner')}</span>
              </div>
            )}
            <PasswordChangeForm />
          </>
        ) : (
          <p className="text-xs text-content-muted">{t(`settings:account.noPasswordForm.${kind}`)}</p>
        )}
      </div>
    </div>
  );
}
