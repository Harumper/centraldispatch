// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { UserIcon } from '@heroicons/react/24/outline';
import { ROLE_BADGES, STATUS_BADGES } from './userBadges';
import DataViewGridItem from '../../components/DataView/DataViewGridItem';
import type { User } from '../../types/models';

interface UserGridItemProps {
  user: User;
  currentUserEmail?: string;
}

export default function UserGridItem({ user: u, currentUserEmail }: UserGridItemProps) {
  const navigate = useNavigate();
  const roleBadge = ROLE_BADGES[u.role];
  const statusBadge = STATUS_BADGES[u.status];

  const displayName = u.email === currentUserEmail
    ? `${u.name || u.email} (you)`
    : (u.name || u.email);

  const badges = [
    { label: roleBadge.label, className: roleBadge.color, icon: roleBadge.icon },
    { label: statusBadge.label, className: statusBadge.color },
  ];

  return (
    <DataViewGridItem
      onClick={() => navigate(`/users/${u.id}`)}
      icon={UserIcon}
      title={displayName}
      subtitle={u.email}
      badges={badges}
    />
  );
}
