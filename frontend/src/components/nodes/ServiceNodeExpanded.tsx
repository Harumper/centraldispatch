// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Expanded panels of the canvas service node (Q3): load-balancer backends and the
 * routes list. Presentational only — node identity, handles and flow stay in ServiceNode.
 */
import clsx from 'clsx';
import { ScaleIcon, GlobeAltIcon } from '@heroicons/react/24/outline';
import type { ServiceNodeBackend, ServiceNodeRoute } from './ServiceNode';

interface Props {
  isExpanded: boolean;
  loadBalancer: boolean;
  backends?: ServiceNodeBackend[];
  lbStrategy?: string | null;
  hasRoutes: boolean;
  routes: ServiceNodeRoute[];
  getFullSubdomain: (route: ServiceNodeRoute) => string;
}

export default function ServiceNodeExpanded({ isExpanded, loadBalancer, backends, lbStrategy, hasRoutes, routes, getFullSubdomain }: Props) {
  return (
    <>
      {/* Expanded: Load Balancer Backends */}
      {isExpanded && loadBalancer && backends && backends.length > 0 && (
        <div className="border-t border-purple-500/30 bg-purple-500/5 rounded-b-lg">
          <div className="px-3 py-2">
            <div className="text-xs text-cat-purple-accent uppercase tracking-wide mb-2 flex items-center gap-1">
              <ScaleIcon className="h-3 w-3" />
              Backends ({backends.length})
            </div>
            <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
              {backends.map((backend, idx) => (
                <div
                  key={backend.id || idx}
                  className="flex items-center justify-between p-2 bg-surface-primary/50 rounded text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={clsx(
                        'w-2 h-2 rounded-full flex-shrink-0',
                        backend.healthy !== false && backend.backend?.reachable !== false ? 'bg-green-500' : 'bg-red-500'
                      )}
                    />
                    <span className="text-content-primary font-mono truncate" title={`${backend.protocol}://${backend.backend?.host || '?'}:${backend.port}`}>
                      {`${backend.protocol}://${backend.backend?.host || '?'}:${backend.port}`}
                    </span>
                  </div>
                  {lbStrategy === 'WEIGHTED' && (
                    <span className="text-cat-purple-accent ml-2 flex-shrink-0">w:{backend.weight}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Expanded: Routes/Subdomains list */}
      {isExpanded && hasRoutes && (
        <div className={clsx(
          "border-t border-border bg-surface-secondary/50",
          !loadBalancer && "rounded-b-lg"
        )}>
          <div className="px-3 py-2">
            <div className="text-xs text-content-muted uppercase tracking-wide mb-2 flex items-center gap-1">
              <GlobeAltIcon className="h-3 w-3" />
              Sous-domaines ({routes.length})
            </div>
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
              {routes.map((route, idx) => (
                <div
                  key={route.id || idx}
                  className="flex items-center justify-between p-2 bg-surface-primary/50 rounded text-xs group hover:bg-surface-primary transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={clsx(
                        'w-2 h-2 rounded-full flex-shrink-0',
                        route.enabled !== false ? 'bg-green-500' : 'bg-gray-500'
                      )}
                    />
                    <span className="text-content-primary font-mono truncate" title={getFullSubdomain(route)}>
                      {getFullSubdomain(route)}
                    </span>
                  </div>
                  {route.pathPrefix && (
                    <span className="text-content-muted ml-2 flex-shrink-0">{route.pathPrefix}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
