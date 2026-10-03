// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSetupStatus } from '../hooks/useSetupStatus';
import { useAuthStore } from '../stores/authStore';

/**
 * First-run gate. Two reasons to be on /setup:
 *  - no administrator yet (needsSetup) → everybody goes there;
 *  - an administrator is signed in but the wizard was never marked complete → resume it
 *    (return from Keycloak, page reload after the admin step).
 * An unknown status (API down) never blocks the app. A temporary password wins over the
 * resume (the server only accepts the password change until it is replaced).
 */
export default function SetupGate({ children }: { children: ReactNode }) {
  const status = useSetupStatus();
  const { isAuthenticated, user } = useAuthStore();
  const { pathname } = useLocation();
  if (status.isPending) {
    return <div className="min-h-screen flex items-center justify-center bg-surface-primary" role="status"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500" /></div>;
  }
  const resume = isAuthenticated && user?.role === 'ADMIN' && !user.mustChangePassword && status.data?.setupCompleted === false;
  if ((status.data?.needsSetup || resume) && pathname !== '/setup') return <Navigate to="/setup" replace />;
  return <>{children}</>;
}
