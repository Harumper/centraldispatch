/**
 * Split-DNS S4: presentation of the per-domain scheduled local-resolution check
 * (TXT blocker + public cascade + Technitium health). Shared by list, grid and detail.
 */
import type { TFunction } from 'i18next';
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon, QuestionMarkCircleIcon } from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import type { LocalCheckStatus } from '../types/models';

export interface LocalCheckStyle { className: string; icon: ComponentType<{ className?: string }> }

export const LOCAL_CHECK_STYLE: Record<LocalCheckStatus, LocalCheckStyle> = {
  OK: { className: 'bg-green-500/20 text-green-300', icon: CheckCircleIcon },
  TXT_MISSING: { className: 'bg-yellow-500/20 text-yellow-300', icon: ExclamationTriangleIcon },
  CASCADE_LEAK: { className: 'bg-red-500/20 text-red-300', icon: XCircleIcon },
  DNS_DOWN: { className: 'bg-red-500/20 text-red-300', icon: XCircleIcon },
  ERROR: { className: 'bg-gray-500/20 text-gray-300', icon: QuestionMarkCircleIcon },
};

export interface Monitored { localZone?: boolean; localCheckStatus?: LocalCheckStatus | null; localCheckedAt?: string | null }

export function formatCheckedAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
}

/** Badge descriptor for DataView list/grid items; null when the domain is not monitored. */
export function localCheckBadgeSpec(d: Monitored, t: TFunction): (LocalCheckStyle & { label: string }) | null {
  if (!d.localZone || !d.localCheckStatus) return null;
  return { ...LOCAL_CHECK_STYLE[d.localCheckStatus], label: t(`domains:localCheck.${d.localCheckStatus}`) };
}
