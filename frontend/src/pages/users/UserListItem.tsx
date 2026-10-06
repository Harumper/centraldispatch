// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserIcon } from '@heroicons/react/24/outline';
import { formatDate } from '../../utils/formatDate';
import DataViewListItem from '../../components/DataView/DataViewListItem';
import { ROLE_BADGES, STATUS_BADGES, PROVIDER_BADGE, NO_ACCESS_BADGE } from './userBadges';
import type { User } from '../../types/models';

interface Props { user: User; currentUserEmail?: string }

export default function UserListItem({ user: u, currentUserEmail }: Props) {
  const { t } = useTranslation(['users', 'common']);
  const navigate = useNavigate();
  const roleBadge = ROLE_BADGES[u.role];
  const statusBadge = STATUS_BADGES[u.status];
  const titleSuffix = u.email === currentUserEmail ? ` (${t('users:detail.you')})` : '';

  return (
    <DataViewListItem
      onClick={() => navigate(`/users/${u.id}`)}
      icon={UserIcon}
      iconColor={u.role === 'ADMIN' ? 'text-red-400' : u.role === 'OPERATOR' ? 'text-yellow-400' : u.role === 'CLIENT' ? 'text-purple-400' : 'text-blue-400'}
      iconBg={u.role === 'ADMIN' ? 'bg-red-500/20' : u.role === 'OPERATOR' ? 'bg-yellow-500/20' : u.role === 'CLIENT' ? 'bg-purple-500/20' : 'bg-blue-500/20'}
      title={`${u.name || u.email}${titleSuffix}`}
      badges={[
        { label: t(roleBadge.label), className: roleBadge.color, icon: roleBadge.icon },
        { label: t(statusBadge.label), className: statusBadge.color, icon: statusBadge.icon },
        ...(u.authProvider ? [{ label: t(`users:security.provider.${u.authProvider}`), className: PROVIDER_BADGE[u.authProvider] }] : []),
        ...(u.hasAccess === false ? [{ label: t('users:access.none'), className: NO_ACCESS_BADGE }] : []),
      ]}
      meta={[
        ...(u.name ? [u.email] : []),
        `${t('users:roleSource')}: ${u.useKeycloakRole ? 'Keycloak' : t('users:roleSourceLocal')}`,
        ...(u.lastLoginAt ? [`${t('users:lastLogin')}: ${formatDate(u.lastLoginAt)}`] : []),
      ]}
      detailTo={`/users/${u.id}`}
    />
  );
}
