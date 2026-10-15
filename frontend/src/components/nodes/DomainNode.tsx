// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { memo, useState } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import {
  GlobeAltIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SignalIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { CertificateType, CertMode, LocalCheckStatus, CertCheckStatus } from '../../types/models';
import { SslBadge, LocalCheckNodeBadge, NoRouteBadge, CertStateBadge } from './nodeBadges';
import CertLayerMarks from './CertLayerMarks';
import DomainCertLock from './DomainCertLock';
import type { Termination } from '../../lib/certLayer';

interface DomainNodeRoute {
  id?: string;
  subdomain?: string;
  serviceUrl?: string;
  enabled?: boolean;
  websocket?: boolean;
}

interface DomainNodeData {
  id: string;
  name: string;
  /** UI-3a cert layer: the domain payload's own fields (the node spreads the domain). */
  tlsTermination?: Termination | null;
  tlsTerminationActive?: Termination | null;
  dispatcherCustody?: 'CENTRAL' | 'ISOLATED' | null;
  /** Lot 1 canvas: state already in the domain payload (A1 certMode, S4 check). */
  certMode?: CertMode | null;
  localCheckStatus?: LocalCheckStatus | null;
  localCheckedAt?: string | null;
  certCheckStatus?: CertCheckStatus | null;
  certNotAfter?: string | null;
  certError?: string | null;
  /** Split-DNS S2: resolved by the internal DNS (Technitium zone exists) — the single 'Local' criterion. */
  localZone?: boolean;
  /** Brique 4: the WAF is per domain — this one is routed through its Dispatcher's WAF. */
  wafEnabled?: boolean;
  certificateType: CertificateType;
  traefikId?: string | null;
  routes?: DomainNodeRoute[];
  _count?: {
    routes?: number;
  };
}

function DomainNode({ data, selected }: NodeProps<DomainNodeData>) {
  const { t } = useTranslation('canvas');
  const [expanded, setExpanded] = useState<boolean>(false);

  const handleClass = 'w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-green-500';

  // Get routes from domain data
  const routes = data.routes || [];
  const routeCount = data._count?.routes || routes.length || 0;

  return (
    <div
      className={clsx(
        // The former SYNC_FAILED red border was dead state (the OVH sync was removed).
        'rounded-lg border-2 transition-all border-border bg-surface-secondary/40',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary',
        'w-[240px]'
      )}
    >
      {/* Handles */}
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      {/* Header - Always visible */}
      <div className="px-4 py-3">
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center">
            <GlobeAltIcon className="h-5 w-5 text-cat-green-accent mr-2" />
            <span className="font-semibold text-content-primary text-sm">{data.name}</span>
          </div>
        </div>

        {/* Badges: certificate + mode, Local DNS + its S4 check, inert domain */}
        <div className="flex flex-wrap items-center gap-1.5 mb-2">
          <DomainCertLock domain={data} />{/* T4: the single lock — certificate state, opens the TLS transit */}
          <SslBadge certificateType={data.certificateType} certMode={data.certMode} />
          {data.localZone && (
            <span className="text-xs px-2 py-0.5 rounded badge-cat-purple">
              {t('canvas:node.localDns')}
            </span>
          )}
          <LocalCheckNodeBadge localZone={data.localZone} status={data.localCheckStatus} checkedAt={data.localCheckedAt} />
          {data.wafEnabled && <span className="text-xs px-2 py-0.5 rounded badge-cat-amber" data-testid="domain-waf-badge">{t('canvas:node.waf')}</span>}{/* brique 4: this domain crosses its Dispatcher's WAF */}
          <CertStateBadge status={data.certCheckStatus} notAfter={data.certNotAfter} error={data.certError} />
          <NoRouteBadge routeCount={routeCount} />
        </div>

        <CertLayerMarks domain={data} />

        {/* Routes summary - clickable to expand */}
        {routeCount > 0 && (
          <button
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="w-full flex items-center justify-between text-xs text-content-secondary hover:text-content-primary transition-colors py-1 px-2 rounded bg-surface-secondary/50 hover:bg-surface-tertiary/50"
          >
            <span>{routeCount} route{routeCount !== 1 ? 's' : ''}</span>
            {expanded ? (
              <ChevronUpIcon className="h-4 w-4" />
            ) : (
              <ChevronDownIcon className="h-4 w-4" />
            )}
          </button>
        )}

        {/* Not assigned warning */}
        {!data.traefikId && (
          <div className="mt-2 text-xs text-cat-yellow-accent italic">
            {t('canvas:node.notAssigned')}
          </div>
        )}
      </div>

      {/* Expanded routes list */}
      {expanded && routes.length > 0 && (
        <div className="border-t border-border px-2 py-2 max-h-[200px] overflow-y-auto">
          <div className="space-y-1">
            {routes.map((route, idx) => (
              <div
                key={route.id || idx}
                className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-surface-secondary/70 hover:bg-surface-tertiary/70"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {route.enabled !== false ? (
                    <SignalIcon className="h-3 w-3 text-cat-green-accent flex-shrink-0" />
                  ) : (
                    <SignalSlashIcon className="h-3 w-3 text-cat-red-accent flex-shrink-0" />
                  )}
                  <span className="text-content-primary truncate">
                    {route.subdomain === '@' ? '/' : route.subdomain}
                  </span>
                  {route.websocket && (
                    <span className="text-cat-purple-accent text-[10px]">WS</span>
                  )}
                </div>
                <div className="flex items-center gap-1 ml-2">
                  <span className="text-content-muted font-mono text-[10px] truncate max-w-[80px]">
                    {route.serviceUrl?.split(':').pop() || '80'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(DomainNode);
