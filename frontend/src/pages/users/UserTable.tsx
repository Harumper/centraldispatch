// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { UserIcon, ChevronRightIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import type { User } from '../../types/models';
import { ROLE_BADGES, STATUS_BADGES, type BadgeConfig } from './userBadges';
import { formatDate } from '../../utils/formatDate';

interface UserTableProps {
  users: User[];
  currentUserEmail: string | undefined;
  onRowClick: (user: User) => void;
}

export default function UserTable({ users, currentUserEmail, onRowClick }: UserTableProps) {
  const { t } = useTranslation(['users', 'common']);
  return (
    <table className="w-full">
      <thead className="bg-surface-tertiary">
        <tr>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('users:user')}</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('users:role')}</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('users:status')}</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('users:roleSource')}</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">{t('users:lastLogin')}</th>
          <th className="px-4 py-3 w-8" />
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {users.map((user) => {
          const roleBadge = ROLE_BADGES[user.role];
          const statusBadge = STATUS_BADGES[user.status];
          const RoleIcon = roleBadge?.icon || UserIcon;
          const StatusIcon = statusBadge?.icon || CheckCircleIcon;

          return (
            <tr key={user.id} onClick={() => onRowClick(user)}
              className="hover:bg-surface-tertiary/50 cursor-pointer">
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-surface-tertiary flex items-center justify-center">
                    <span className="text-lg font-medium text-content-secondary">
                      {(user.name || user.email).charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <div className="font-medium text-content-primary">
                      {user.name || '-'}
                      {user.email === currentUserEmail && (
                        <span className="ml-2 text-xs text-link">({t('users:detail.you')})</span>
                      )}
                    </div>
                    <div className="text-sm text-content-secondary">{user.email}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${roleBadge?.color || 'bg-border-secondary text-content-primary'}`}>
                  <RoleIcon className="h-3 w-3" />
                  {roleBadge ? t(roleBadge.label) : user.role}
                </span>
              </td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${statusBadge?.color || 'bg-border-secondary text-content-primary'}`}>
                  <StatusIcon className="h-3 w-3" />
                  {statusBadge ? t(statusBadge.label) : user.status}
                </span>
              </td>
              <td className="px-4 py-3">
                <span className={`text-xs ${user.useKeycloakRole ? 'text-cat-blue-accent' : 'text-content-secondary'}`}>
                  {user.useKeycloakRole ? 'Keycloak' : t('users:roleSourceLocal')}
                </span>
                {user.keycloakRoles?.length > 0 && (
                  <div className="text-xs text-content-muted mt-1">
                    KC: {user.keycloakRoles.slice(0, 2).join(', ')}
                    {user.keycloakRoles.length > 2 && ` +${user.keycloakRoles.length - 2}`}
                  </div>
                )}
              </td>
              <td className="px-4 py-3">
                {user.lastLoginAt ? (
                  <div>
                    <div className="text-sm text-content-secondary">{formatDate(user.lastLoginAt)}</div>
                    <div className="text-xs text-content-muted">{t('users:loginCount', { count: user.loginCount })}</div>
                  </div>
                ) : (
                  <span className="text-content-muted text-sm">{t('common:never')}</span>
                )}
              </td>
              <td className="px-4 py-3">
                <ChevronRightIcon className="h-4 w-4 text-content-muted" />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export type { BadgeConfig };
