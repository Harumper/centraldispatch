// SPDX-License-Identifier: AGPL-3.0-or-later
import { Suspense, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useSetupStatus } from '../../hooks/useSetupStatus';

/** Renders its (lazy) children only when the server runs the opt-in VPN module. */
export default function VpnFeature({ children }: { children: ReactNode }) {
  const status = useSetupStatus();
  if (status.isPending) return null;
  if (!status.data?.features?.vpn) return <Navigate to="/" replace />;
  return <Suspense fallback={<div className="p-8 text-sm text-content-muted">…</div>}>{children}</Suspense>;
}
