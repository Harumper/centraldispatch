import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { traefikApi } from '../services/api';
import {
  CubeIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';

interface DockerRoute {
  name: string;
  rule?: string;
  service?: string;
  tls?: boolean;
  status?: string;
  entryPoints?: string[];
  instanceName?: string;
  dockerNetwork?: string;
}

interface DockerRoutesInstance {
  instanceName: string;
  dockerNetwork?: string;
  routes?: DockerRoute[];
}

export default function DockerRoutesPanel() {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  const { data: dockerRoutesData, isLoading, refetch, isRefetching } = useQuery<DockerRoutesInstance[]>({
    queryKey: ['docker-routes'],
    queryFn: () => traefikApi.getAllDockerRoutes().then((res) => res.data),
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  // Flatten all routes from all instances
  const allRoutes: DockerRoute[] = dockerRoutesData?.flatMap(instance =>
    instance.routes?.map(route => ({
      ...route,
      instanceName: instance.instanceName,
      dockerNetwork: instance.dockerNetwork,
    })) || []
  ) || [];

  // Extract domain from rule (e.g., Host(`example.com`) -> example.com)
  const extractDomain = (rule?: string): string => {
    const match = rule?.match(/Host\(`([^`]+)`\)|HostSNI\(`([^`]+)`\)/);
    return match ? (match[1] || match[2]) : (rule || '');
  };

  if (!dockerRoutesData || allRoutes.length === 0) {
    return null; // Don't show panel if no Docker routes
  }

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden min-w-[280px] max-w-[350px]">
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3 bg-gray-750 cursor-pointer hover:bg-gray-700 transition-colors"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          <CubeIcon className="h-5 w-5 text-cyan-400" />
          <span className="text-white font-semibold text-sm">Docker Routes</span>
          <span className="bg-cyan-600/30 text-cyan-400 px-2 py-0.5 rounded-full text-xs">
            {allRoutes.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.stopPropagation();
              refetch();
            }}
            className="p-1 text-gray-400 hover:text-white transition-colors"
            title="Refresh"
          >
            <ArrowPathIcon className={`h-4 w-4 ${isRefetching ? 'animate-spin' : ''}`} />
          </button>
          {isExpanded ? (
            <ChevronUpIcon className="h-4 w-4 text-gray-400" />
          ) : (
            <ChevronDownIcon className="h-4 w-4 text-gray-400" />
          )}
        </div>
      </div>

      {/* Content */}
      {isExpanded && (
        <div className="max-h-[300px] overflow-y-auto">
          {isLoading ? (
            <div className="p-4 text-center text-gray-400 text-sm">
              Loading Docker routes...
            </div>
          ) : (
            <div className="divide-y divide-gray-700/50">
              {allRoutes.map((route, index) => (
                <div
                  key={`${route.name}-${index}`}
                  className="px-4 py-3 hover:bg-gray-700/30 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      {/* Route name / domain */}
                      <div className="flex items-center gap-2">
                        {route.tls && (
                          <LockClosedIcon className="h-3.5 w-3.5 text-green-400 flex-shrink-0" title="TLS enabled" />
                        )}
                        <span className="text-white text-sm font-medium truncate">
                          {extractDomain(route.rule)}
                        </span>
                      </div>
                      {/* Service name */}
                      <div className="text-xs text-gray-400 mt-1 truncate">
                        → {route.service?.replace('@docker', '')}
                      </div>
                      {/* Instance info */}
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-cyan-400/70">
                          {route.instanceName}
                        </span>
                        {route.dockerNetwork && (
                          <span className="text-xs text-gray-500">
                            ({route.dockerNetwork})
                          </span>
                        )}
                      </div>
                    </div>
                    {/* Status */}
                    <div className="flex-shrink-0">
                      {route.status === 'enabled' ? (
                        <CheckCircleIcon className="h-4 w-4 text-green-400" title="Enabled" />
                      ) : (
                        <ExclamationCircleIcon className="h-4 w-4 text-yellow-400" title={route.status} />
                      )}
                    </div>
                  </div>
                  {/* Entry points */}
                  {route.entryPoints && route.entryPoints.length > 0 && (
                    <div className="flex gap-1 mt-2 flex-wrap">
                      {route.entryPoints.map(ep => (
                        <span
                          key={ep}
                          className="bg-gray-700 text-gray-300 px-1.5 py-0.5 rounded text-xs"
                        >
                          {ep}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      {isExpanded && (
        <div className="px-4 py-2 bg-gray-750 border-t border-gray-700">
          <p className="text-xs text-gray-500">
            Auto-discovered via Docker provider
          </p>
        </div>
      )}
    </div>
  );
}
