// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { memo, useState } from 'react';
import ServiceNodeExpanded from './ServiceNodeExpanded';
import { Handle, Position, NodeProps } from 'reactflow';
import { ServerIcon, SignalIcon, SignalSlashIcon, ChevronDownIcon, ChevronUpIcon, GlobeAltIcon, LockClosedIcon, ShieldCheckIcon } from '@heroicons/react/24/solid';
import { ScaleIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';
import type {
  ServiceStatus,
  CertificateType,
  LoadBalancerStrategy,
} from '../../types/models';
import { unreachableBackends } from '../../lib/nodeState';

export interface ServiceNodeRoute {
  id?: string;
  subdomain?: string;
  pathPrefix?: string | null;
  serviceUrl?: string;
  enabled?: boolean;
  tlsEnabled?: boolean;
  domain?: {
    name?: string;
    certificateType?: CertificateType;
  } | null;
}

export interface ServiceNodeBackend {
  id?: string;
  port: number;
  protocol: string;
  /** B3 sweep fields (reachable / lastError) travel with the backend row. */
  backend?: { host: string; name: string; reachable?: boolean; lastError?: string | null; lastCheckedAt?: string | null } | null;
  weight: number;
  healthy?: boolean;
}

interface ServiceNodeData {
  name: string;
  status: ServiceStatus;
  host?: string | null;
  port?: number | null;
  environment?: string | null;
  loadBalancer?: boolean;
  lbStrategy?: LoadBalancerStrategy | null;
  lbStickySessions?: boolean;
  backends?: ServiceNodeBackend[];
  routes?: ServiceNodeRoute[];
  tags?: string[];
}

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500',
  OFFLINE: 'bg-red-500',
  UNKNOWN: 'bg-gray-500',
  MAINTENANCE: 'bg-yellow-500',
};

const statusBorders: Record<ServiceStatus, string> = {
  ONLINE: 'border-cat-green-border bg-green-500/10',
  OFFLINE: 'border-cat-red-border bg-red-500/10',
  UNKNOWN: 'border-gray-500 bg-gray-500/10',
  MAINTENANCE: 'border-cat-yellow-border bg-yellow-500/10',
};

function ServiceNode({ data, selected }: NodeProps<ServiceNodeData>) {
  const { t } = useTranslation('canvas');
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const handleClass = 'w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-orange-500';

  const routes = data.routes || [];
  const backends = data.backends || [];
  const hasRoutes = routes.length > 0;
  const hasBackends = !!data.loadBalancer && backends.length > 0;
  const canExpand = hasRoutes || hasBackends;
  // Lot 1 canvas: a service is not healthy when the 5-min reachability sweep (B3) cannot reach a backend.
  const down = unreachableBackends(backends);
  const hasDown = down.length > 0;

  // Check TLS status
  const hasSecureRoutes = routes.some(r => r.tlsEnabled);
  const certificateTypes = [...new Set(routes.map(r => r.domain?.certificateType).filter(Boolean))] as CertificateType[];

  const getCertIcon = (): React.ReactNode => {
    if (!hasSecureRoutes) return null;
    if (certificateTypes.includes('LETSENCRYPT'))
      return <ShieldCheckIcon className="h-3.5 w-3.5 text-cat-green-accent" title="Let's Encrypt" />;
    return <LockClosedIcon className="h-3.5 w-3.5 text-cat-green-accent" title="TLS" />;
  };

  const getFullSubdomain = (route: ServiceNodeRoute): string => {
    const subdomain = route.subdomain === '@' ? '' : (route.subdomain || '') + '.';
    const domain = route.domain?.name || '';
    const path = route.pathPrefix || '';
    return `${subdomain}${domain}${path}`;
  };

  return (
    <div
      className={clsx(
        'rounded-lg border-2 w-[240px] transition-all',
        hasDown ? 'border-cat-red-border bg-red-500/10' : (statusBorders[data.status] || 'border-gray-500 bg-gray-500/10'),
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary'
      )}
    >
      {/* 1 handle per side - orange for services */}
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      {/* Main content */}
      <div className="px-4 py-3">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <ServerIcon className="h-5 w-5 text-cat-orange-accent" />
            <span className="font-semibold text-content-primary text-sm">{data.name}</span>
            {getCertIcon()}
          </div>
          <div className="flex items-center gap-2">
            <div className={clsx('w-3 h-3 rounded-full', hasDown ? 'bg-red-500' : statusColors[data.status])} title={hasDown ? `${down.length} backend(s) unreachable` : data.status} data-testid="service-dot" />
            {canExpand && (
              <button
                onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className="p-0.5 hover:bg-surface-tertiary rounded transition-colors"
                title={isExpanded ? 'Reduire' : 'Developper'}
              >
                {isExpanded ? (
                  <ChevronUpIcon className="h-4 w-4 text-content-secondary" />
                ) : (
                  <ChevronDownIcon className="h-4 w-4 text-content-secondary" />
                )}
              </button>
            )}
          </div>
        </div>

        {hasDown && (
          <div className="mb-2 text-xs px-2 py-0.5 rounded bg-danger-bg text-danger inline-flex items-center gap-1" data-testid="backend-unreachable"
            title={down.map(b => `${b.host ?? '?'}: ${b.lastError ?? 'unreachable'}`).join('\n')}>
            <SignalSlashIcon className="h-3 w-3" />{down.length} backend{down.length > 1 ? 's' : ''} unreachable
          </div>
        )}
        {/* Environment badge */}
        {data.environment && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-neutral">
              {data.environment}
            </span>
          </div>
        )}

        {/* Backend URL or Load Balancer info */}
        <div className="text-xs text-content-secondary space-y-1">
          {data.loadBalancer ? (
            <>
              <div className="flex items-center gap-1.5">
                <ScaleIcon className="h-3.5 w-3.5 text-cat-purple-accent" />
                <span className="text-cat-purple font-medium">{t('canvas:node.loadBalancer')}</span>
              </div>
              <div className="flex items-center gap-2 text-content-muted">
                <span className="capitalize">{data.lbStrategy?.toLowerCase().replace('_', ' ') || 'round robin'}</span>
                <span>•</span>
                <span>{t('canvas:node.backendsCount', { count: data.backends?.length || 0 })}</span>
              </div>
              {data.lbStickySessions && (
                <div className="text-cat-purple-accent/70 text-[10px]">{t('canvas:node.stickySessions')}</div>
              )}
            </>
          ) : (
            <div className="flex items-center">
              {data.status === 'ONLINE' ? (
                <SignalIcon className="h-3 w-3 mr-1 text-cat-green-accent" />
              ) : (
                <SignalSlashIcon className="h-3 w-3 mr-1 text-cat-red-accent" />
              )}
              <span className="font-mono">{data.backends?.[0]?.protocol || 'http'}://{data.host}:{data.port}</span>
            </div>
          )}
        </div>

        {/* Collapsed: Show route/backend count as clickable badges */}
        {!isExpanded && canExpand && (
          <div className="mt-2 flex flex-wrap gap-1">
            {hasBackends && (
              <button
                onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                  e.stopPropagation();
                  setIsExpanded(true);
                }}
                className="flex items-center gap-1 px-2 py-1 bg-purple-500/20 hover:bg-purple-500/30 rounded text-cat-purple text-xs transition-colors"
              >
                <ScaleIcon className="h-3 w-3" />
                {backends.length} backend{backends.length > 1 ? 's' : ''}
              </button>
            )}
            {hasRoutes && (
              <button
                onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                  e.stopPropagation();
                  setIsExpanded(true);
                }}
                className="flex items-center gap-1 px-2 py-1 bg-orange-500/20 hover:bg-orange-500/30 rounded text-cat-orange text-xs transition-colors"
              >
                <GlobeAltIcon className="h-3 w-3" />
                {routes.length} route{routes.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        )}

        {/* Tags (only when collapsed) */}
        {!isExpanded && data.tags && data.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {data.tags.slice(0, 3).map((tag, idx) => (
              <span
                key={idx}
                className="text-xs px-1.5 py-0.5 bg-surface-tertiary rounded text-content-secondary"
              >
                {tag}
              </span>
            ))}
            {data.tags.length > 3 && (
              <span className="text-xs text-content-muted">+{data.tags.length - 3}</span>
            )}
          </div>
        )}
      </div>

      <ServiceNodeExpanded
        isExpanded={isExpanded} loadBalancer={!!data.loadBalancer} backends={data.backends}
        lbStrategy={data.lbStrategy} hasRoutes={hasRoutes} routes={routes} getFullSubdomain={getFullSubdomain} />
    </div>
  );
}
export default memo(ServiceNode);
