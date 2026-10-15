// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { GlobeAltIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { CertMode, LocalCheckStatus, CertCheckStatus } from '../../types/models';
import { SslBadge, LocalCheckNodeBadge, NoRouteBadge, CertStateBadge } from './nodeBadges';
import CertLayerMarks from './CertLayerMarks';
import DomainCertLock from './DomainCertLock';
import type { Termination } from '../../lib/certLayer';

interface DomainBlockData {
  id: string;
  name: string;
  /** Split-DNS S2: resolved by the internal DNS (Technitium zone exists). */
  localZone?: boolean;
  /** Brique 4: the WAF is per domain — this one is routed through its Dispatcher's WAF. */
  wafEnabled?: boolean;
  certificateType: string;
  /** Lot 1 canvas: state already in the API payload. */
  certMode?: CertMode | null;
  localCheckStatus?: LocalCheckStatus | null;
  localCheckedAt?: string | null;
  certCheckStatus?: CertCheckStatus | null;
  certNotAfter?: string | null;
  certError?: string | null;
  /** UI-3a cert layer. */
  tlsTermination?: Termination | null;
  tlsTerminationActive?: Termination | null;
  dispatcherCustody?: 'CENTRAL' | 'ISOLATED' | null;
  routeCount?: number;
  serviceCount: number;
  onlineCount: number;
  offlineCount: number;
}

const handleClass = 'w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-[#10b981]';

function DomainBlockNode({ data, selected }: NodeProps<DomainBlockData>) {
  const { t } = useTranslation('canvas');
  return (
    <div
      className={clsx(
        'rounded-lg border-2 border-cat-green-border bg-green-500/10 transition-all w-[240px]',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary'
      )}
    >
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      <div className="px-4 py-3">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center min-w-0 flex-1">
            <GlobeAltIcon className="h-5 w-5 text-cat-green-accent mr-2 flex-shrink-0" />
            <span className="font-semibold text-content-primary text-sm truncate">{data.name}</span>
          </div>
        </div>

        {/* Badges: certificate + mode, Local DNS + its S4 check, inert domain */}
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          <DomainCertLock domain={data} />{/* T4: the single lock — certificate state, opens the TLS transit */}
          <SslBadge certificateType={data.certificateType} certMode={data.certMode} />
          {data.localZone && (
            <span className="text-xs px-2 py-0.5 rounded badge-cat-purple">{t('canvas:node.localDns')}</span>
          )}
          <LocalCheckNodeBadge localZone={data.localZone} status={data.localCheckStatus} checkedAt={data.localCheckedAt} />
          {data.wafEnabled && <span className="text-xs px-2 py-0.5 rounded badge-cat-amber" data-testid="domain-waf-badge">{t('canvas:node.waf')}</span>}{/* brique 4: this domain crosses its Dispatcher's WAF */}
          <CertStateBadge status={data.certCheckStatus} notAfter={data.certNotAfter} error={data.certError} />
          <NoRouteBadge routeCount={data.routeCount} />
        </div>

        <CertLayerMarks domain={data} />

        {/* Service count */}
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-cat-green-accent">{data.serviceCount}</span>
            <span className="text-xs text-content-secondary">services</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-green-400" />
              <span className="text-cat-green-accent">{data.onlineCount}</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-400" />
              <span className="text-cat-red-accent">{data.offlineCount}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(DomainBlockNode);
