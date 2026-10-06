// SPDX-License-Identifier: AGPL-3.0-or-later
import { Suspense, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useFeatures } from '../../hooks/useFeatures';

/** Renders its (lazy) children only when the server runs the opt-in VPN module. */
export default function VpnFeature({ children }: { children: ReactNode }) {
  const { ready, vpn } = useFeatures();
  if (!ready) return null;
  if (!vpn) return <Navigate to="/" replace />;
  return <Suspense fallback={<div className="p-8 text-sm text-content-muted">…</div>}>{children}</Suspense>;
}
