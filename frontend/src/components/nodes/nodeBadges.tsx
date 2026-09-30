/** Small state badges shared by the canvas domain nodes (block + detail views). */
import { ShieldCheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { CertMode, LocalCheckStatus } from '../../types/models';
import { LOCAL_CHECK_STYLE, LOCAL_CHECK_LABEL, formatCheckedAt } from '../../lib/localCheck';
import { sslBadgeText } from '../../lib/nodeState';

export function SslBadge({ certificateType, certMode }: { certificateType: string; certMode?: CertMode | null }) {
  const text = sslBadgeText(certificateType, certMode);
  if (!text) return certificateType === 'NONE' ? <span className="text-xs px-2 py-0.5 rounded bg-gray-500/20 text-gray-400">No cert</span> : null;
  return (
    <span className="flex items-center text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300" title={certMode === 'HTTP_PER_HOST' ? 'HTTP-01: one certificate per routed host' : 'DNS-01: one wildcard certificate'}>
      <ShieldCheckIcon className="h-3 w-3 mr-1" />{text}
    </span>
  );
}

/** S4 monitoring of an internally-resolved domain; nothing until the first scheduled check. */
export function LocalCheckNodeBadge({ localZone, status, checkedAt }: { localZone?: boolean; status?: LocalCheckStatus | null; checkedAt?: string | null }) {
  if (!localZone || !status) return null;
  const { className, icon: Icon } = LOCAL_CHECK_STYLE[status];
  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded', className)} title={`Last check: ${formatCheckedAt(checkedAt)}`} data-testid="local-check">
      <Icon className="h-3 w-3" />{LOCAL_CHECK_LABEL[status]}
    </span>
  );
}

/** A domain without any route is inert: the Master emits nothing for it (it may even serve the default cert). */
export function NoRouteBadge({ routeCount }: { routeCount: number | undefined }) {
  if (routeCount === undefined || routeCount > 0) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300" title="No route: nothing is generated for this domain — it is inert until a route exists" data-testid="no-route">
      <ExclamationTriangleIcon className="h-3 w-3" />No route
    </span>
  );
}
