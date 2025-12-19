import { useState, useMemo } from 'react';
import {
  MagnifyingGlassIcon,
  FunnelIcon,
  CheckCircleIcon,
  XCircleIcon,
  GlobeAltIcon,
  ServerIcon,
  SignalIcon,
} from '@heroicons/react/24/outline';

export default function RoutesTable({ domains, services }) {
  const [search, setSearch] = useState('');
  const [filterDomain, setFilterDomain] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Flatten all routes from domains
  const allRoutes = useMemo(() => {
    const routes = [];
    domains?.forEach((domain) => {
      domain.routes?.forEach((route) => {
        routes.push({
          ...route,
          domainName: domain.name,
          domainProvider: domain.provider,
          fullDomain:
            route.subdomain === '@'
              ? domain.name
              : `${route.subdomain}.${domain.name}`,
        });
      });
    });
    return routes;
  }, [domains]);

  // Filter routes
  const filteredRoutes = useMemo(() => {
    return allRoutes.filter((route) => {
      // Search filter
      if (search) {
        const searchLower = search.toLowerCase();
        const matchesSearch =
          route.fullDomain.toLowerCase().includes(searchLower) ||
          route.serviceUrl?.toLowerCase().includes(searchLower) ||
          route.name?.toLowerCase().includes(searchLower);
        if (!matchesSearch) return false;
      }

      // Domain filter
      if (filterDomain && route.domainName !== filterDomain) {
        return false;
      }

      // Status filter
      if (filterStatus === 'enabled' && route.enabled === false) {
        return false;
      }
      if (filterStatus === 'disabled' && route.enabled !== false) {
        return false;
      }

      return true;
    });
  }, [allRoutes, search, filterDomain, filterStatus]);

  // Get unique domain names for filter
  const domainNames = useMemo(() => {
    return [...new Set(domains?.map((d) => d.name) || [])].sort();
  }, [domains]);

  // Group by domain for summary
  const routesByDomain = useMemo(() => {
    const grouped = {};
    filteredRoutes.forEach((route) => {
      if (!grouped[route.domainName]) {
        grouped[route.domainName] = [];
      }
      grouped[route.domainName].push(route);
    });
    return grouped;
  }, [filteredRoutes]);

  return (
    <div className="h-full flex flex-col bg-gray-900">
      {/* Header with filters */}
      <div className="p-4 border-b border-gray-700 space-y-3">
        <div className="flex items-center gap-4">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search routes..."
              className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
            />
          </div>

          {/* Domain filter */}
          <select
            value={filterDomain}
            onChange={(e) => setFilterDomain(e.target.value)}
            className="px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-primary-500"
          >
            <option value="">All Domains</option>
            {domainNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          {/* Status filter */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-primary-500"
          >
            <option value="">All Status</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>

        {/* Summary */}
        <div className="flex items-center gap-4 text-sm text-gray-400">
          <span>{filteredRoutes.length} routes</span>
          <span>•</span>
          <span>{Object.keys(routesByDomain).length} domains</span>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full">
          <thead className="bg-gray-800 sticky top-0">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Status
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Domain
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Subdomain
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Target
              </th>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Options
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700">
            {filteredRoutes.map((route, idx) => (
              <tr
                key={route.id || idx}
                className="hover:bg-gray-800/50 transition-colors"
              >
                {/* Status */}
                <td className="px-4 py-3">
                  {route.enabled !== false ? (
                    <CheckCircleIcon className="h-5 w-5 text-green-400" />
                  ) : (
                    <XCircleIcon className="h-5 w-5 text-red-400" />
                  )}
                </td>

                {/* Domain */}
                <td className="px-4 py-3">
                  <div className="flex items-center">
                    <GlobeAltIcon className="h-4 w-4 text-green-400 mr-2" />
                    <span className="text-white text-sm">{route.domainName}</span>
                  </div>
                </td>

                {/* Subdomain */}
                <td className="px-4 py-3">
                  <span className="text-white font-mono text-sm">
                    {route.subdomain === '@' ? '(root)' : route.subdomain}
                  </span>
                  {route.pathPrefix && (
                    <span className="text-gray-500 ml-1">{route.pathPrefix}</span>
                  )}
                </td>

                {/* Target */}
                <td className="px-4 py-3">
                  <div className="flex items-center">
                    <ServerIcon className="h-4 w-4 text-orange-400 mr-2" />
                    <span className="text-gray-300 font-mono text-sm">
                      {route.serviceUrl}
                    </span>
                  </div>
                </td>

                {/* Options */}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {route.websocket && (
                      <span className="px-2 py-0.5 text-xs rounded bg-purple-500/20 text-purple-300">
                        WebSocket
                      </span>
                    )}
                    {route.tlsEnabled && (
                      <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-300">
                        TLS
                      </span>
                    )}
                    {route.basicAuth && (
                      <span className="px-2 py-0.5 text-xs rounded bg-yellow-500/20 text-yellow-300">
                        Auth
                      </span>
                    )}
                    {route.ipWhitelist?.length > 0 && (
                      <span className="px-2 py-0.5 text-xs rounded bg-blue-500/20 text-blue-300">
                        IP Filter
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filteredRoutes.length === 0 && (
          <div className="flex items-center justify-center h-40 text-gray-500">
            No routes found
          </div>
        )}
      </div>
    </div>
  );
}
