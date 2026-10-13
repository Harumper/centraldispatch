// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useFeatures } from '../hooks/useFeatures';
import { useQuery } from '@tanstack/react-query';
import { UsersIcon, ClockIcon, KeyIcon } from '@heroicons/react/24/outline';
import { Link, useNavigate } from 'react-router-dom';
import { usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import UserProfile from './users/UserProfile';
import UserListItem from './users/UserListItem';
import UserGridItem from './users/UserGridItem';
import UserAccessAlerts from './users/UserAccessAlerts';
import { DataView } from '../components/DataView';
import type { User, UserRole, UserStatus } from '../types/models';

interface MyInfo {
  email: string; name?: string; role: UserRole; status: UserStatus;
  permissions?: string[]; keycloakRoles?: string[];
}

export default function Users() {
  const { t } = useTranslation(['users', 'common']);
  const { delegation } = useFeatures();
  const navigate = useNavigate();
  const { user: currentUser } = useAuthStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes('users:write');

  const { data: users = [], isLoading } = useQuery<User[]>({
    queryKey: ['users', { search, status: statusFilter, role: roleFilter }],
    queryFn: () => usersApi.list({ search, status: statusFilter, role: roleFilter }) as Promise<User[]>,
    enabled: isAdmin,
  });

  const { data: myInfo } = useQuery<MyInfo>({
    queryKey: ['users', 'me'],
    queryFn: () => usersApi.getMe() as Promise<MyInfo>,
  });

  const filtered = useMemo(() => {
    if (!users) return [];
    return users.filter((u) => {
      if (search) {
        const q = search.toLowerCase();
        if (!u.name?.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [users, search]);

  const pendingUsers = users.filter((u) => u.status === 'PENDING');

  if (!isAdmin) return <UserProfile myInfo={myInfo} />;

  const sc = "px-3 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/50";

  return (
    <>
      <DataView
        title={t('users:title')}
        subtitle={t('users:subtitle')}
        icon={UsersIcon}
        addButton={{ label: t('users:addUser'), to: '/users/new' }}
        headerExtra={/* Settings refonte: the authentication config lives in Settings → Access (cross-link) */
          <Link to="/settings/auth" data-testid="users-auth-settings-link" className="inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg bg-surface-tertiary text-content-primary hover:bg-surface-tertiary/70 border border-border-secondary">
            <KeyIcon className="h-4 w-4" />{t('users:authSettingsLink')}
          </Link>}
        data={filtered}
        isLoading={isLoading}
        keyExtractor={(u) => u.id}
        renderListItem={(u) => <UserListItem user={u} currentUserEmail={currentUser?.email} />}
        renderGridItem={(u) => <UserGridItem user={u} currentUserEmail={currentUser?.email} />}
        searchPlaceholder={t('users:search')}
        searchValue={search}
        onSearch={setSearch}
        filterSlot={
          <>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={sc}>
              <option value="">{t('users:allStatuses')}</option>
              <option value="ACTIVE">{t('common:status.active')}</option>
              <option value="INACTIVE">{t('common:status.inactive')}</option>
              <option value="PENDING">{t('common:status.pending')}</option>
            </select>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className={sc}>
              <option value="">{t('users:allRoles')}</option>
              <option value="ADMIN">{t('common:roles.admin')}</option>
              <option value="OPERATOR">Operator</option>
              <option value="VIEWER">Viewer</option>
              {delegation && <option value="CLIENT">{t('users:badges.client')}</option>}
            </select>
          </>
        }
        alertSlot={
          <>
          <UserAccessAlerts users={users} />
          {pendingUsers.length > 0 ? (
            <div className="bg-orange-900/30 border border-orange-600 rounded-lg p-3 flex items-center gap-3">
              <ClockIcon className="h-5 w-5 text-orange-500 flex-shrink-0" />
              <span className="text-sm text-orange-300 font-medium">{pendingUsers.length} {t('users:detail.awaitingApproval')}</span>
              <div className="flex gap-2">
                {pendingUsers.map((u) => (
                  <button key={u.id} onClick={(e) => { e.stopPropagation(); navigate(`/users/${u.id}`); }}
                    className="px-2 py-0.5 bg-orange-600/30 hover:bg-orange-600/50 border border-orange-600 rounded text-xs text-orange-300">
                    {u.name || u.email}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          </>
        }
        emptyIcon={UsersIcon}
        emptyText={t('users:noUsers')}
        viewKey="users"
      />
    </>
  );
}
