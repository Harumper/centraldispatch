import {
  UserIcon,
  KeyIcon,
  EyeIcon,
  WrenchScrewdriverIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import type { User, UserRole, UserStatus } from '../../types/models';
import { formatDate } from '../../utils/formatDate';

interface BadgeConfig {
  label: string;
  color: string;
  icon: ComponentType<{ className?: string }>;
}

export const ROLE_BADGES: Record<UserRole, BadgeConfig> = {
  ADMIN: { label: 'Admin', color: 'bg-red-600 text-content-primary', icon: KeyIcon },
  OPERATOR: { label: 'Operator', color: 'bg-yellow-600 text-content-primary', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'Viewer', color: 'bg-blue-600 text-content-primary', icon: EyeIcon },
};

export const STATUS_BADGES: Record<UserStatus, BadgeConfig> = {
  ACTIVE: { label: 'Active', color: 'bg-green-600 text-content-primary', icon: CheckCircleIcon },
  INACTIVE: { label: 'Inactive', color: 'bg-gray-600 text-content-primary', icon: XCircleIcon },
  PENDING: { label: 'Pending', color: 'bg-orange-600 text-content-primary', icon: ClockIcon },
};

interface UserTableProps {
  users: User[];
  currentUserEmail: string | undefined;
  onRowClick: (user: User) => void;
}

export default function UserTable({ users, currentUserEmail, onRowClick }: UserTableProps) {
  return (
    <table className="w-full">
      <thead className="bg-surface-tertiary">
        <tr>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">User</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Role</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Status</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Role Source</th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Last Login</th>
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
                        <span className="ml-2 text-xs text-primary-400">(you)</span>
                      )}
                    </div>
                    <div className="text-sm text-content-secondary">{user.email}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${roleBadge?.color || 'bg-gray-600 text-content-primary'}`}>
                  <RoleIcon className="h-3 w-3" />
                  {roleBadge?.label || user.role}
                </span>
              </td>
              <td className="px-4 py-3">
                <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${statusBadge?.color || 'bg-gray-600 text-content-primary'}`}>
                  <StatusIcon className="h-3 w-3" />
                  {statusBadge?.label || user.status}
                </span>
              </td>
              <td className="px-4 py-3">
                <span className={`text-xs ${user.useKeycloakRole ? 'text-blue-400' : 'text-content-secondary'}`}>
                  {user.useKeycloakRole ? 'Keycloak' : 'Local'}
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
                    <div className="text-xs text-content-muted">{user.loginCount} login(s)</div>
                  </div>
                ) : (
                  <span className="text-content-muted text-sm">Never</span>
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
