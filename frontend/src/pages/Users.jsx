import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import {
  UserIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  TrashIcon,
  PencilIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  KeyIcon,
  EyeIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';

const ROLE_BADGES = {
  ADMIN: { label: 'Admin', color: 'bg-red-600 text-white', icon: KeyIcon },
  OPERATOR: { label: 'Operator', color: 'bg-yellow-600 text-white', icon: WrenchScrewdriverIcon },
  VIEWER: { label: 'Viewer', color: 'bg-blue-600 text-white', icon: EyeIcon },
};

const STATUS_BADGES = {
  ACTIVE: { label: 'Active', color: 'bg-green-600 text-white', icon: CheckCircleIcon },
  INACTIVE: { label: 'Inactive', color: 'bg-gray-600 text-white', icon: XCircleIcon },
  PENDING: { label: 'Pending', color: 'bg-orange-600 text-white', icon: ClockIcon },
};

function UserModal({ user, onClose, onSave }) {
  const [formData, setFormData] = useState({
    email: user?.email || '',
    name: user?.name || '',
    role: user?.role || 'VIEWER',
    status: user?.status || 'ACTIVE',
    useKeycloakRole: user?.useKeycloakRole ?? true,
    notes: user?.notes || '',
  });

  const isEditing = !!user;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/50" onClick={onClose} />

        <div className="relative bg-gray-800 rounded-lg shadow-xl max-w-lg w-full p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white">
              {isEditing ? 'Edit User' : 'Create User'}
            </h3>
            <button
              onClick={onClose}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-gray-700"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Email
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                disabled={isEditing}
                required
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:opacity-50"
                placeholder="user@example.com"
              />
              {isEditing && (
                <p className="text-xs text-gray-500 mt-1">Email cannot be changed</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Name
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                placeholder="John Doe"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Role
              </label>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              >
                <option value="VIEWER">Viewer - Read-only access</option>
                <option value="OPERATOR">Operator - Can deploy and manage</option>
                <option value="ADMIN">Admin - Full access</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Status
              </label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="PENDING">Pending Approval</option>
              </select>
            </div>

            <div className="flex items-center">
              <input
                type="checkbox"
                id="useKeycloakRole"
                checked={formData.useKeycloakRole}
                onChange={(e) => setFormData({ ...formData, useKeycloakRole: e.target.checked })}
                className="h-4 w-4 rounded border-gray-600 bg-gray-700 text-primary-600 focus:ring-primary-500"
              />
              <label htmlFor="useKeycloakRole" className="ml-2 text-sm text-gray-300">
                Use Keycloak role (if available)
              </label>
            </div>
            <p className="text-xs text-gray-500 -mt-2">
              When enabled, user's role will be derived from Keycloak realm/client roles
            </p>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">
                Admin Notes
              </label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
                placeholder="Internal notes about this user..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-300 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
              >
                {isEditing ? 'Save Changes' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function ApprovalModal({ user, onClose, onApprove, onReject }) {
  const [role, setRole] = useState('VIEWER');

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/50" onClick={onClose} />

        <div className="relative bg-gray-800 rounded-lg shadow-xl max-w-md w-full p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white">User Approval</h3>
            <button
              onClick={onClose}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-gray-700"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-6">
            <p className="text-gray-300 mb-2">
              <strong>{user.name || user.email}</strong> is requesting access.
            </p>
            <p className="text-sm text-gray-400 mb-4">
              Email: {user.email}
              {user.keycloakRoles?.length > 0 && (
                <>
                  <br />
                  Keycloak roles: {user.keycloakRoles.join(', ')}
                </>
              )}
            </p>

            <label className="block text-sm font-medium text-gray-300 mb-1">
              Assign Role
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            >
              <option value="VIEWER">Viewer - Read-only access</option>
              <option value="OPERATOR">Operator - Can deploy and manage</option>
              <option value="ADMIN">Admin - Full access</option>
            </select>
          </div>

          <div className="flex justify-end gap-3">
            <button
              onClick={() => onReject(user.id)}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
            >
              Reject
            </button>
            <button
              onClick={() => onApprove(user.id, role)}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors"
            >
              Approve
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Users() {
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuthStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [editingUser, setEditingUser] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [approvingUser, setApprovingUser] = useState(null);

  // Check if current user has admin permissions
  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.permissions?.includes('users:write');

  // Fetch users
  const { data: users = [], isLoading, error } = useQuery({
    queryKey: ['users', { search, status: statusFilter, role: roleFilter }],
    queryFn: () => usersApi.list({ search, status: statusFilter, role: roleFilter }),
    enabled: isAdmin,
  });

  // Fetch current user info
  const { data: myInfo } = useQuery({
    queryKey: ['users', 'me'],
    queryFn: usersApi.getMe,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: usersApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => usersApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditingUser(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: usersApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const approveMutation = useMutation({
    mutationFn: ({ id, role }) => usersApi.approve(id, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setApprovingUser(null);
    },
  });

  const rejectMutation = useMutation({
    mutationFn: usersApi.reject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setApprovingUser(null);
    },
  });

  const handleSave = (formData) => {
    if (editingUser) {
      updateMutation.mutate({ id: editingUser.id, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  };

  const handleDelete = (user) => {
    if (confirm(`Are you sure you want to delete ${user.name || user.email}?`)) {
      deleteMutation.mutate(user.id);
    }
  };

  const pendingUsers = users.filter(u => u.status === 'PENDING');

  // Non-admin view
  if (!isAdmin) {
    return (
      <div className="p-6">
        <div className="max-w-2xl mx-auto">
          <div className="bg-gray-800 rounded-lg border border-gray-700 p-6">
            <div className="flex items-center gap-3 mb-6">
              <UserIcon className="h-8 w-8 text-primary-500" />
              <h1 className="text-2xl font-bold text-white">My Profile</h1>
            </div>

            {myInfo && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-gray-400">Email</label>
                    <p className="text-white">{myInfo.email}</p>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400">Name</label>
                    <p className="text-white">{myInfo.name || '-'}</p>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400">Role</label>
                    <div className="flex items-center gap-2 mt-1">
                      {ROLE_BADGES[myInfo.role] && (
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${ROLE_BADGES[myInfo.role].color}`}>
                          {ROLE_BADGES[myInfo.role].label}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm text-gray-400">Status</label>
                    <div className="flex items-center gap-2 mt-1">
                      {STATUS_BADGES[myInfo.status] && (
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_BADGES[myInfo.status].color}`}>
                          {STATUS_BADGES[myInfo.status].label}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {myInfo.permissions && (
                  <div className="pt-4 border-t border-gray-700">
                    <label className="text-sm text-gray-400 block mb-2">Permissions</label>
                    <div className="flex flex-wrap gap-2">
                      {myInfo.permissions.map((perm) => (
                        <span
                          key={perm}
                          className="px-2 py-1 bg-gray-700 rounded text-xs text-gray-300"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {myInfo.keycloakRoles?.length > 0 && (
                  <div className="pt-4 border-t border-gray-700">
                    <label className="text-sm text-gray-400 block mb-2">Keycloak Roles</label>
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

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <ShieldCheckIcon className="h-8 w-8 text-primary-500" />
          <div>
            <h1 className="text-2xl font-bold text-white">User Management</h1>
            <p className="text-gray-400">Manage users and their access permissions</p>
          </div>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
        >
          <UserPlusIcon className="h-5 w-5" />
          Add User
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
      <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 mb-6">
        <div className="flex flex-wrap gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
              <input
                type="text"
                placeholder="Search by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="PENDING">Pending</option>
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500"
          >
            <option value="">All Roles</option>
            <option value="ADMIN">Admin</option>
            <option value="OPERATOR">Operator</option>
            <option value="VIEWER">Viewer</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-gray-400">Loading users...</div>
        ) : error ? (
          <div className="p-8 text-center text-red-400">Error loading users: {error.message}</div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-gray-400">
            No users found
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-900/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  User
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Role
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Role Source
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Last Login
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {users.map((user) => {
                const roleBadge = ROLE_BADGES[user.role];
                const statusBadge = STATUS_BADGES[user.status];
                const RoleIcon = roleBadge?.icon || UserIcon;
                const StatusIcon = statusBadge?.icon || CheckCircleIcon;

                return (
                  <tr key={user.id} className="hover:bg-gray-700/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center">
                          <span className="text-lg font-medium text-gray-300">
                            {(user.name || user.email).charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div>
                          <div className="font-medium text-white">
                            {user.name || '-'}
                            {user.email === currentUser?.email && (
                              <span className="ml-2 text-xs text-primary-400">(you)</span>
                            )}
                          </div>
                          <div className="text-sm text-gray-400">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${roleBadge?.color || 'bg-gray-600 text-white'}`}>
                        <RoleIcon className="h-3 w-3" />
                        {roleBadge?.label || user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${statusBadge?.color || 'bg-gray-600 text-white'}`}>
                        <StatusIcon className="h-3 w-3" />
                        {statusBadge?.label || user.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${user.useKeycloakRole ? 'text-blue-400' : 'text-gray-400'}`}>
                        {user.useKeycloakRole ? 'Keycloak' : 'Local'}
                      </span>
                      {user.keycloakRoles?.length > 0 && (
                        <div className="text-xs text-gray-500 mt-1">
                          KC: {user.keycloakRoles.slice(0, 2).join(', ')}
                          {user.keycloakRoles.length > 2 && ` +${user.keycloakRoles.length - 2}`}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {user.lastLoginAt ? (
                        <div>
                          <div className="text-sm text-gray-300">
                            {new Date(user.lastLoginAt).toLocaleDateString()}
                          </div>
                          <div className="text-xs text-gray-500">
                            {user.loginCount} login(s)
                          </div>
                        </div>
                      ) : (
                        <span className="text-gray-500 text-sm">Never</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {user.status === 'PENDING' && (
                          <button
                            onClick={() => setApprovingUser(user)}
                            className="p-1.5 text-orange-400 hover:text-orange-300 hover:bg-gray-700 rounded-lg transition-colors"
                            title="Review"
                          >
                            <CheckCircleIcon className="h-5 w-5" />
                          </button>
                        )}
                        <button
                          onClick={() => setEditingUser(user)}
                          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
                          title="Edit"
                        >
                          <PencilIcon className="h-5 w-5" />
                        </button>
                        <button
                          onClick={() => handleDelete(user)}
                          disabled={user.email === currentUser?.email}
                          className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
          onApprove={(id, role) => approveMutation.mutate({ id, role })}
          onReject={(id) => rejectMutation.mutate(id)}
        />
      )}
    </div>
  );
}
