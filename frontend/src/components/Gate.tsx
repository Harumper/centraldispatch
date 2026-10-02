// SPDX-License-Identifier: AGPL-3.0-or-later
import { ReactNode } from 'react';
import { useAuthStore } from '../stores/authStore';

interface GateProps {
  /**
   * A single permission string (e.g. "backends:delete") or an array. When
   * an array is passed the user needs ANY of the listed permissions.
   */
  permission: string | string[];
  /** Optional node shown when the user lacks the permission. */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Render children only when the current user has the required permission.
 *
 * Not a security mechanism — the backend is still the source of truth.
 * This is UX defensive: hide the button instead of letting the user click
 * it and get a 403 toast.
 *
 * Usage:
 *   <Gate permission="backends:delete">
 *     <button onClick={handleDelete}>Delete</button>
 *   </Gate>
 */
export default function Gate({ permission, fallback = null, children }: GateProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const hasAnyPermission = useAuthStore((s) => s.hasAnyPermission);

  const allowed = Array.isArray(permission)
    ? hasAnyPermission(permission)
    : hasPermission(permission);

  return allowed ? <>{children}</> : <>{fallback}</>;
}
