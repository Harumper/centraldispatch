import { useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { User, UserRole } from '../../types/models';

interface ApprovalModalProps {
  user: User;
  onClose: () => void;
  onApprove: (userId: string, role: UserRole) => void;
  onReject: (userId: string) => void;
}

export default function ApprovalModal({ user, onClose, onApprove, onReject }: ApprovalModalProps) {
  const [role, setRole] = useState<UserRole>('VIEWER');

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="fixed inset-0 bg-surface-overlay" onClick={onClose} />

        <div className="relative bg-surface-secondary rounded-lg shadow-xl max-w-md w-full p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-content-primary">User Approval</h3>
            <button
              onClick={onClose}
              className="p-1 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          <div className="mb-6">
            <p className="text-content-secondary mb-2">
              <strong>{user.name || user.email}</strong> is requesting access.
            </p>
            <p className="text-sm text-content-secondary mb-4">
              Email: {user.email}
              {user.keycloakRoles?.length > 0 && (
                <>
                  <br />
                  Keycloak roles: {user.keycloakRoles.join(', ')}
                </>
              )}
            </p>

            <label className="block text-sm font-medium text-content-secondary mb-1">
              Assign Role
            </label>
            <select
              value={role}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRole(e.target.value as UserRole)}
              className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            >
              <option value="VIEWER">Viewer - Read-only access</option>
              <option value="OPERATOR">Operator - Can deploy and manage</option>
              <option value="ADMIN">Admin - Full access</option>
            </select>
          </div>

          <div className="flex justify-end gap-3">
            <button
              onClick={() => onReject(user.id)}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-content-primary rounded-lg transition-colors"
            >
              Reject
            </button>
            <button
              onClick={() => onApprove(user.id, role)}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-content-primary rounded-lg transition-colors"
            >
              Approve
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
