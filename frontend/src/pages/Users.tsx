import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { useConfirm } from '../components/ConfirmModal';
import UserModal from './users/UserModal';
import ApprovalModal from './users/ApprovalModal';
import UserTable from './users/UserTable';
import UserProfile from './users/UserProfile';
import {
  ShieldCheckIcon,
  UserPlusIcon,
  ClockIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import type { User, UserRole, UserStatus } from '../types/models';

interface UserFormData {
  email: string;
  name: string;
  role: string;
  status: string;
  useKeycloakRole: boolean;
  notes: string;
}

interface MyInfo {
  email: string;
  name?: string;
  role: UserRole;
  status: UserStatus;
  permissions?: string[];
  keycloakRoles?: string[];
}

export default function Users() {
  const { t } = useTranslation(['users', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { user: currentUser } = useAuthStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [approvingUser, setApprovingUser] = useState<User | null>(null);

  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes('users:write');

  const { data: users = [], isLoading, error } = useQuery<User[]>({
    queryKey: ['users', { search, status: statusFilter, role: roleFilter }],
    queryFn: () => usersApi.list({ search, status: statusFilter, role: roleFilter }) as Promise<User[]>,
    enabled: isAdmin,
  });

  const { data: myInfo } = useQuery<MyInfo>({
    queryKey: ['users', 'me'],
    queryFn: () => usersApi.getMe() as Promise<MyInfo>,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => usersApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => usersApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditingUser(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => usersApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: string }) => usersApi.approve(id, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setApprovingUser(null);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => usersApi.reject(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setApprovingUser(null);
    },
  });

  const handleSave = (formData: UserFormData) => {
    if (editingUser) {
      updateMutation.mutate({ id: editingUser.id, data: formData as unknown as Record<string, unknown> });
    } else {
      createMutation.mutate(formData as unknown as Record<string, unknown>);
    }
  };

  const handleDelete = async (user: User) => {
    if (await confirm({ title: 'Delete User', message: `Are you sure you want to delete ${user.name || user.email}?`, confirmLabel: 'Delete', variant: 'danger' })) {
      deleteMutation.mutate(user.id);
    }
  };

  const pendingUsers = users.filter((u) => u.status === 'PENDING');

  // Non-admin view
  if (!isAdmin) {
    return <UserProfile myInfo={myInfo} />;
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <ShieldCheckIcon className="h-8 w-8 text-primary-500" />
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{t('users:title')}</h1>
            <p className="text-content-secondary">{t('users:subtitle')}</p>
          </div>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-content-primary rounded-lg transition-colors"
        >
          <UserPlusIcon className="h-5 w-5" />
          {t('users:addUser')}
        </button>
      </div>

      {/* Pending Approvals Alert */}
      {pendingUsers.length > 0 && (
        <div className="mb-6 bg-orange-900/30 border border-orange-600 rounded-lg p-4">
          <div className="flex items-center gap-2 mb-2">
            <ClockIcon className="h-5 w-5 text-orange-500" />
            <h3 className="font-medium text-orange-400">
              {pendingUsers.length} user(s) awaiting approval
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingUsers.map((user) => (
              <button
                key={user.id}
                onClick={() => setApprovingUser(user)}
                className="px-3 py-1 bg-orange-600/30 hover:bg-orange-600/50 border border-orange-600 rounded-lg text-sm text-orange-300 transition-colors"
              >
                {user.name || user.email}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-surface-secondary rounded-lg border border-border p-4 mb-6">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-content-secondary" />
              <input
                type="text"
                placeholder={t('users:search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500"
          >
            <option value="">{t('users:allStatuses')}</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="PENDING">Pending</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500"
          >
            <option value="">{t('users:allRoles')}</option>
            <option value="ADMIN">Admin</option>
            <option value="OPERATOR">Operator</option>
            <option value="VIEWER">Viewer</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-surface-secondary rounded-lg border border-border overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-content-secondary">{t('common:loading')}</div>
        ) : error ? (
          <div className="p-8 text-center text-red-400">{t('common:errors.loadFailed')}: {(error as Error).message}</div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-content-secondary">{t('users:noUsers')}</div>
        ) : (
          <UserTable
            users={users}
            currentUserEmail={currentUser?.email}
            onEdit={(user) => setEditingUser(user)}
            onDelete={handleDelete}
            onApprove={(user) => setApprovingUser(user)}
          />
        )}
      </div>

      {/* Modals */}
      {(showCreateModal || editingUser) && (
        <UserModal
          user={editingUser}
          onClose={() => {
            setShowCreateModal(false);
            setEditingUser(null);
          }}
          onSave={handleSave}
        />
      )}

      {approvingUser && (
        <ApprovalModal
          user={approvingUser}
          onClose={() => setApprovingUser(null)}
          onApprove={(id: string, role: string) => approveMutation.mutate({ id, role })}
          onReject={(id: string) => rejectMutation.mutate(id)}
        />
      )}
    </div>
  );
}
