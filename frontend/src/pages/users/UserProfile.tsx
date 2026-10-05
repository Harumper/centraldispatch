// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { UserIcon } from '@heroicons/react/24/outline';
import { ROLE_BADGES, STATUS_BADGES } from './userBadges';
import type { UserRole, UserStatus } from '../../types/models';

interface ProfileInfo {
  email: string;
  name?: string;
  role: UserRole;
  status: UserStatus;
  permissions?: string[];
  keycloakRoles?: string[];
}

interface UserProfileProps {
  myInfo: ProfileInfo | undefined;
}

export default function UserProfile({ myInfo }: UserProfileProps) {
  const { t } = useTranslation(['users']);
  return (
    <div className="p-6">
      <div className="max-w-2xl mx-auto">
        <div className="bg-surface-secondary rounded-lg border border-border p-6">
          <div className="flex items-center gap-3 mb-6">
            <UserIcon className="h-8 w-8 text-primary-500" />
            <h1 className="text-2xl font-bold text-content-primary">{t('users:myProfile')}</h1>
          </div>

          {myInfo && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm text-content-secondary">{t('users:email')}</label>
                  <p className="text-content-primary">{myInfo.email}</p>
                </div>
                <div>
                  <label className="text-sm text-content-secondary">{t('users:name')}</label>
                  <p className="text-content-primary">{myInfo.name || '-'}</p>
                </div>
                <div>
                  <label className="text-sm text-content-secondary">{t('users:role')}</label>
                  <div className="flex items-center gap-2 mt-1">
                    {ROLE_BADGES[myInfo.role] && (
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${ROLE_BADGES[myInfo.role].color}`}>
                        {t(ROLE_BADGES[myInfo.role].label)}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <label className="text-sm text-content-secondary">{t('users:status')}</label>
                  <div className="flex items-center gap-2 mt-1">
                    {STATUS_BADGES[myInfo.status] && (
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGES[myInfo.status].color}`}>
                        {t(STATUS_BADGES[myInfo.status].label)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {myInfo.permissions && (
                <div className="pt-4 border-t border-border">
                  <label className="text-sm text-content-secondary block mb-2">{t('users:permissions')}</label>
                  <div className="flex flex-wrap gap-2">
                    {myInfo.permissions.map((perm) => (
                      <span
                        key={perm}
                        className="px-2 py-1 bg-surface-tertiary rounded text-xs text-content-secondary"
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {myInfo.keycloakRoles && myInfo.keycloakRoles.length > 0 && (
                <div className="pt-4 border-t border-border">
                  <label className="text-sm text-content-secondary block mb-2">{t('users:keycloakRoles')}</label>
                  <div className="flex flex-wrap gap-2">
                    {myInfo.keycloakRoles.map((role) => (
                      <span
                        key={role}
                        className="px-2 py-1 bg-primary-900/50 border border-primary-700 rounded text-xs text-primary-300"
                      >
                        {role}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
