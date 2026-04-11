import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { User, UserRole, UserStatus } from '../../types/models';

interface UserFormData {
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  useKeycloakRole: boolean;
  notes: string;
}

interface UserModalProps {
  user?: User | null;
  onClose: () => void;
  onSave: (data: UserFormData) => void;
}

export default function UserModal({ user, onClose, onSave }: UserModalProps) {
  const [formData, setFormData] = useState<UserFormData>({
    email: user?.email || '',
    name: user?.name || '',
    role: user?.role || 'VIEWER',
    status: user?.status || 'ACTIVE',
    useKeycloakRole: user?.useKeycloakRole ?? true,
    notes: user?.notes || '',
  });

  const isEditing = !!user;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-surface-overlay" onClick={onClose} />

        <div className="relative bg-surface-secondary rounded-lg shadow-xl max-w-lg w-full p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-content-primary">
              {isEditing ? 'Edit User' : 'Create User'}
            </h3>
            <button
              onClick={onClose}
              className="p-1 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-content-secondary mb-1">
                Email
              </label>
              <input
                type="email"
                value={formData.email}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, email: e.target.value })}
                disabled={isEditing}
                required
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent disabled:opacity-50"
                placeholder="user@example.com"
              />
              {isEditing && (
                <p className="text-xs text-content-muted mt-1">Email cannot be changed</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-content-secondary mb-1">
                Name
              </label>
              <input
                type="text"
                value={formData.name}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                placeholder="John Doe"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-content-secondary mb-1">
                Role
              </label>
              <select
                value={formData.role}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, role: e.target.value as UserRole })}
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              >
                <option value="VIEWER">Viewer - Read-only access</option>
                <option value="OPERATOR">Operator - Can deploy and manage</option>
                <option value="ADMIN">Admin - Full access</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-content-secondary mb-1">
                Status
              </label>
              <select
                value={formData.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFormData({ ...formData, status: e.target.value as UserStatus })}
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent"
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
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, useKeycloakRole: e.target.checked })}
                className="h-4 w-4 rounded border-border-secondary bg-surface-tertiary text-primary-600 focus:ring-primary-500"
              />
              <label htmlFor="useKeycloakRole" className="ml-2 text-sm text-content-secondary">
                Use Keycloak role (if available)
              </label>
            </div>
            <p className="text-xs text-content-muted -mt-2">
              When enabled, user&apos;s role will be derived from Keycloak realm/client roles
            </p>

            <div>
              <label className="block text-sm font-medium text-content-secondary mb-1">
                Admin Notes
              </label>
              <textarea
                value={formData.notes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setFormData({ ...formData, notes: e.target.value })}
                rows={3}
                className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
                placeholder="Internal notes about this user..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-content-primary rounded-lg transition-colors"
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
