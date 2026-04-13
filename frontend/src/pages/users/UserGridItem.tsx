import { useNavigate } from 'react-router-dom';
import { ROLE_BADGES, STATUS_BADGES } from './UserTable';
import type { User } from '../../types/models';

interface UserGridItemProps {
  user: User;
  currentUserEmail?: string;
}

export default function UserGridItem({ user: u, currentUserEmail }: UserGridItemProps) {
  const navigate = useNavigate();
  const roleBadge = ROLE_BADGES[u.role];
  const statusBadge = STATUS_BADGES[u.status];
  const RoleIcon = roleBadge.icon;

  return (
    <div
      onClick={() => navigate(`/users/${u.id}`)}
      className="bg-surface-secondary rounded-xl p-5 border border-border transition-colors cursor-pointer hover:border-border-secondary"
    >
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-surface-tertiary flex items-center justify-center flex-shrink-0">
          <span className="text-lg font-medium text-content-secondary">
            {(u.name || u.email).charAt(0).toUpperCase()}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-content-primary truncate">
            {u.name || u.email}
            {u.email === currentUserEmail && <span className="text-xs text-primary-400 ml-1">(you)</span>}
          </p>
          <p className="text-xs text-content-muted truncate">{u.email}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${roleBadge.color}`}>
          <RoleIcon className="h-3 w-3" />{roleBadge.label}
        </span>
        <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${statusBadge.color}`}>
          {statusBadge.label}
        </span>
      </div>
    </div>
  );
}
