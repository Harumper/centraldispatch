import { memo, useState } from 'react';
import { Handle, Position } from 'reactflow';
import { ServerIcon, SignalIcon, SignalSlashIcon, ChevronDownIcon, ChevronUpIcon, GlobeAltIcon, LockClosedIcon, ShieldCheckIcon } from '@heroicons/react/24/solid';
import { LockOpenIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';

function ServiceNode({ data, selected }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const statusColors = {
    ONLINE: 'bg-green-500',
    OFFLINE: 'bg-red-500',
    UNKNOWN: 'bg-gray-500',
    MAINTENANCE: 'bg-yellow-500',
  };

  const statusBorders = {
    ONLINE: 'border-green-500 bg-green-500/10',
    OFFLINE: 'border-red-500 bg-red-500/10',
    UNKNOWN: 'border-gray-500 bg-gray-500/10',
    MAINTENANCE: 'border-yellow-500 bg-yellow-500/10',
  };

  // Orange handles for service nodes
  const handleClass = 'w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-orange-500';

  const routes = data.routes || [];
  const hasRoutes = routes.length > 0;

  // Check TLS status
  const hasSecureRoutes = routes.some(r => r.tlsEnabled);
  const certificateTypes = [...new Set(routes.map(r => r.domain?.certificateType).filter(Boolean))];

  const getCertIcon = () => {
    if (!hasSecureRoutes) {
      return null; // No icon if no TLS
    }
    if (certificateTypes.includes('LETSENCRYPT')) {
      return <ShieldCheckIcon className="h-3.5 w-3.5 text-green-400" title="Let's Encrypt" />;
    }
    if (certificateTypes.includes('MKCERT')) {
      return <LockClosedIcon className="h-3.5 w-3.5 text-blue-400" title="mkcert (local)" />;
    }
    return <LockClosedIcon className="h-3.5 w-3.5 text-green-400" title="TLS" />;
  };

  // Build full subdomain display
  const getFullSubdomain = (route) => {
    const subdomain = route.subdomain === '@' ? '' : route.subdomain + '.';
    const domain = route.domain?.name || '';
    const path = route.pathPrefix || '';
    return `${subdomain}${domain}${path}`;
  };

  return (
    <div
      className={clsx(
        'rounded-lg border-2 min-w-[200px] transition-all',
        statusBorders[data.status] || 'border-gray-500 bg-gray-500/10',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900',
        isExpanded && 'min-w-[280px]'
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
            <ServerIcon className="h-5 w-5 text-orange-400" />
            <span className="font-semibold text-white text-sm">{data.name}</span>
            {getCertIcon()}
          </div>
          <div className="flex items-center gap-2">
            <div className={clsx('w-3 h-3 rounded-full', statusColors[data.status])} />
            {hasRoutes && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsExpanded(!isExpanded);
                }}
                className="p-0.5 hover:bg-gray-700 rounded transition-colors"
                title={isExpanded ? 'Collapse routes' : 'Expand routes'}
              >
                {isExpanded ? (
                  <ChevronUpIcon className="h-4 w-4 text-gray-400" />
                ) : (
                  <ChevronDownIcon className="h-4 w-4 text-gray-400" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Environment badge */}
        {data.environment && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs px-2 py-0.5 rounded bg-gray-700 text-gray-300">
              {data.environment}
            </span>
          </div>
        )}

        {/* Backend URL */}
        <div className="text-xs text-gray-400 space-y-1">
          <div className="flex items-center">
            {data.status === 'ONLINE' ? (
              <SignalIcon className="h-3 w-3 mr-1 text-green-400" />
            ) : (
              <SignalSlashIcon className="h-3 w-3 mr-1 text-red-400" />
            )}
            <span className="font-mono">{data.protocol}://{data.host}:{data.port}</span>
          </div>
        </div>

        {/* Collapsed: Show route count as clickable badge */}
        {!isExpanded && hasRoutes && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(true);
            }}
            className="mt-2 flex items-center gap-1 px-2 py-1 bg-orange-500/20 hover:bg-orange-500/30 rounded text-orange-300 text-xs transition-colors"
          >
            <GlobeAltIcon className="h-3 w-3" />
            {routes.length} sous-domaine{routes.length > 1 ? 's' : ''}
          </button>
        )}

        {/* Tags (only when collapsed) */}
        {!isExpanded && data.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-2">
            {data.tags.slice(0, 3).map((tag, idx) => (
              <span
                key={idx}
                className="text-xs px-1.5 py-0.5 bg-gray-700 rounded text-gray-400"
              >
                {tag}
              </span>
            ))}
            {data.tags.length > 3 && (
              <span className="text-xs text-gray-500">+{data.tags.length - 3}</span>
            )}
          </div>
        )}
      </div>

      {/* Expanded: Routes/Subdomains list */}
      {isExpanded && hasRoutes && (
        <div className="border-t border-gray-700 bg-gray-800/50 rounded-b-lg">
          <div className="px-3 py-2">
            <div className="text-xs text-gray-500 uppercase tracking-wide mb-2 flex items-center gap-1">
              <GlobeAltIcon className="h-3 w-3" />
              Sous-domaines ({routes.length})
            </div>
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
              {routes.map((route, idx) => (
                <div
                  key={route.id || idx}
                  className="flex items-center justify-between p-2 bg-gray-900/50 rounded text-xs group hover:bg-gray-900 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={clsx(
                        'w-2 h-2 rounded-full flex-shrink-0',
                        route.enabled !== false ? 'bg-green-500' : 'bg-gray-500'
                      )}
                    />
                    <span className="text-white font-mono truncate" title={getFullSubdomain(route)}>
                      {getFullSubdomain(route)}
                    </span>
                  </div>
                  {route.pathPrefix && (
                    <span className="text-gray-500 ml-2 flex-shrink-0">{route.pathPrefix}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(ServiceNode);
