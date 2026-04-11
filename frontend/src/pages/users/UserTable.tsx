import {
  UserIcon,
  TrashIcon,
  PencilIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  KeyIcon,
  EyeIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import type { User, UserRole, UserStatus } from '../../types/models';
import { formatDate } from '../../utils/formatDate';

interface BadgeConfig {
  label: string;
  color: string;
  icon: ComponentType<{ className?: string }>;
}

const ROLE_BADGES: Record<UserRole, BadgeConfig> = {
  ADMIN: { label: 'Admin', color: 'bg-red-600 text-content-primary', icon: KeyIcon },
  OPERATOR: { label: 'Operator', color: 'bg-yellow-600 text-content-primary', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'Viewer', color: 'bg-blue-600 text-content-primary', icon: EyeIcon },
};

const STATUS_BADGES: Record<UserStatus, BadgeConfig> = {
  ACTIVE: { label: 'Active', color: 'bg-green-600 text-content-primary', icon: CheckCircleIcon },
  INACTIVE: { label: 'Inactive', color: 'bg-gray-600 text-content-primary', icon: XCircleIcon },
  PENDING: { label: 'Pending', color: 'bg-orange-600 text-content-primary', icon: ClockIcon },
};

interface UserTableProps {
  users: User[];
  currentUserEmail: string | undefined;
  onEdit: (user: User) => void;
  onDelete: (user: User) => void;
  onApprove: (user: User) => void;
}

export default function UserTable({
  users,
  currentUserEmail,
  onEdit,
  onDelete,
  onApprove,
}: UserTableProps) {
  return (
    <table className="w-full">
      <thead className="bg-surface-tertiary">
        <tr>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">
            User
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">
            Role
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">
            Status
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">
            Role Source
          </th>
          <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">
            Last Login
          </th>
          <th className="px-4 py-3 text-right text-xs font-medium text-content-secondary uppercase tracking-wider">
            Actions
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {users.map((user) => {
          const roleBadge = ROLE_BADGES[user.role];
          const statusBadge = STATUS_BADGES[user.status];
          const RoleIcon = roleBadge?.icon || UserIcon;
          const StatusIcon = statusBadge?.icon || CheckCircleIcon;

          return (
            <tr key={user.id} className="hover:bg-surface-tertiary/50">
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
                    <div className="text-sm text-content-secondary">
                      {formatDate(user.lastLoginAt)}
                    </div>
                    <div className="text-xs text-content-muted">
                      {user.loginCount} login(s)
                    </div>
                  </div>
                ) : (
                  <span className="text-content-muted text-sm">Never</span>
                )}
              </td>
              <td className="px-4 py-3 text-right">
                <div className="flex items-center justify-end gap-2">
                  {user.status === 'PENDING' && (
                    <button
                      onClick={() => onApprove(user)}
                      className="p-1.5 text-orange-400 hover:text-orange-300 hover:bg-surface-tertiary rounded-lg transition-colors"
                      title="Review"
                    >
                      <CheckCircleIcon className="h-5 w-5" />
                    </button>
                  )}
                  <button
                    onClick={() => onEdit(user)}
                    className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors"
                    title="Edit"
                  >
                    <PencilIcon className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => onDelete(user)}
                    disabled={user.email === currentUserEmail}
                    className="p-1.5 text-content-secondary hover:text-red-400 hover:bg-surface-tertiary rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Delete"
                  >
                    <TrashIcon className="h-5 w-5" />
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export { ROLE_BADGES, STATUS_BADGES };
export type { BadgeConfig };
