import { memo, useState } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import {
  GlobeAltIcon,
  ShieldCheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SignalIcon,
  SignalSlashIcon,
} from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type {
  DomainStatus,
  DomainProvider,
  CertificateType,
  Route,
} from '../../types/models';

interface DomainNodeRoute {
  id?: string;
  subdomain?: string;
  serviceUrl?: string;
  enabled?: boolean;
  websocket?: boolean;
}

interface DomainNodeData {
  name: string;
  status: DomainStatus;
  provider: DomainProvider;
  certificateType: CertificateType;
  traefikId?: string | null;
  routes?: DomainNodeRoute[];
  _count?: {
    routes?: number;
  };
}

const statusColors: Record<DomainStatus, string> = {
  ACTIVE: 'border-green-500 bg-green-500/10',
  INACTIVE: 'border-gray-500 bg-gray-500/10',
  ERROR: 'border-red-500 bg-red-500/10',
  PENDING_SYNC: 'border-yellow-500 bg-yellow-500/10',
};

const providerLabels: Record<DomainProvider, { text: string; color: string }> = {
  OVH: { text: 'OVH', color: 'text-blue-400' },
  CLOUDFLARE: { text: 'CF', color: 'text-orange-400' },
  MANUAL: { text: 'DNS', color: 'text-gray-400' },
  LOCAL: { text: 'LCL', color: 'text-purple-400' },
};

function DomainNode({ data, selected }: NodeProps<DomainNodeData>) {
  const [expanded, setExpanded] = useState<boolean>(false);

  const handleClass = 'w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-green-500';

  // Get routes from domain data
  const routes = data.routes || [];
  const routeCount = data._count?.routes || routes.length || 0;

  // Group routes by subdomain prefix for better organization
  const groupedRoutes = routes.reduce<Record<string, DomainNodeRoute[]>>((acc, route) => {
    const prefix = route.subdomain?.split('.')[0] || '@';
    if (!acc[prefix]) acc[prefix] = [];
    acc[prefix].push(route);
    return acc;
  }, {});

  return (
    <div
      className={clsx(
        'rounded-lg border-2 transition-all',
        statusColors[data.status] || 'border-gray-500 bg-gray-500/10',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900',
        expanded ? 'min-w-[280px]' : 'min-w-[180px]'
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
            <GlobeAltIcon className="h-5 w-5 text-green-400 mr-2" />
            <span className="font-semibold text-white text-sm">{data.name}</span>
          </div>
          <span className={clsx(
            'text-xs font-bold px-1.5 py-0.5 rounded bg-gray-800',
            providerLabels[data.provider]?.color || 'text-gray-400'
          )}>
            {providerLabels[data.provider]?.text || data.provider}
          </span>
        </div>

        {/* Badges */}
        <div className="flex items-center gap-2 mb-2">
          {data.certificateType === 'MKCERT' && (
            <span className="flex items-center text-xs px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
              <ShieldCheckIcon className="h-3 w-3 mr-1" />
              mkcert
            </span>
          )}
          {data.certificateType === 'LETSENCRYPT' && (
            <span className="flex items-center text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-300">
              <ShieldCheckIcon className="h-3 w-3 mr-1" />
              SSL
            </span>
          )}
          {data.provider === 'LOCAL' && (
            <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
              Local
            </span>
          )}
        </div>

        {/* Routes summary - clickable to expand */}
        {routeCount > 0 && (
          <button
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="w-full flex items-center justify-between text-xs text-gray-400 hover:text-white transition-colors py-1 px-2 rounded bg-gray-800/50 hover:bg-gray-700/50"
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
          <div className="mt-2 text-xs text-yellow-400 italic">
            Not assigned
          </div>
        )}
      </div>

      {/* Expanded routes list */}
      {expanded && routes.length > 0 && (
        <div className="border-t border-gray-700 px-2 py-2 max-h-[200px] overflow-y-auto">
          <div className="space-y-1">
            {routes.map((route, idx) => (
              <div
                key={route.id || idx}
                className="flex items-center justify-between text-xs px-2 py-1.5 rounded bg-gray-800/70 hover:bg-gray-700/70"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {route.enabled !== false ? (
                    <SignalIcon className="h-3 w-3 text-green-400 flex-shrink-0" />
                  ) : (
                    <SignalSlashIcon className="h-3 w-3 text-red-400 flex-shrink-0" />
                  )}
                  <span className="text-white truncate">
                    {route.subdomain === '@' ? '/' : route.subdomain}
                  </span>
                  {route.websocket && (
                    <span className="text-purple-400 text-[10px]">WS</span>
                  )}
                </div>
                <div className="flex items-center gap-1 ml-2">
                  <span className="text-gray-500 font-mono text-[10px] truncate max-w-[80px]">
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
