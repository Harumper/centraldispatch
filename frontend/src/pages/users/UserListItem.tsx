import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DataViewActions from '../../components/DataView/DataViewActions';
import { formatDate } from '../../utils/formatDate';
import { ROLE_BADGES, STATUS_BADGES } from './UserTable';
import type { User } from '../../types/models';

interface UserListItemProps {
  user: User;
  currentUserEmail?: string;
}

export default function UserListItem({ user: u, currentUserEmail }: UserListItemProps) {
  const { t } = useTranslation(['users', 'common']);
  const navigate = useNavigate();
  const roleBadge = ROLE_BADGES[u.role];
  const statusBadge = STATUS_BADGES[u.status];
  const RoleIcon = roleBadge.icon;
  const StatusIcon = statusBadge.icon;

  return (
    <div
      onClick={() => navigate(`/users/${u.id}`)}
      className="bg-surface-secondary rounded-xl p-5 border border-border transition-colors cursor-pointer hover:border-border-secondary flex items-center gap-4"
    >
      {/* Avatar */}
      <div className="w-10 h-10 rounded-full bg-surface-tertiary flex items-center justify-center flex-shrink-0">
        <span className="text-lg font-medium text-content-secondary">
          {(u.name || u.email).charAt(0).toUpperCase()}
        </span>
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-content-primary truncate">{u.name || u.email}</span>
          {u.email === currentUserEmail && (
            <span className="text-xs text-primary-400">({t('users:detail.you')})</span>
          )}
          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${roleBadge.color}`}>
            <RoleIcon className="h-3 w-3" />{roleBadge.label}
          </span>
          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge.color}`}>
            <StatusIcon className="h-3 w-3" />{statusBadge.label}
          </span>
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
          {u.name && <span>{u.email}</span>}
          <span>{u.useKeycloakRole ? 'Keycloak' : 'Local'}</span>
          {u.lastLoginAt && <><span>·</span><span>{t('users:lastLogin')}: {formatDate(u.lastLoginAt)}</span></>}
        </div>
      </div>

      <DataViewActions detailTo={`/users/${u.id}`} />
    </div>
  );
}
