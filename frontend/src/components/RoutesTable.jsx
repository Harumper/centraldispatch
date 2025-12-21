import { useState, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MagnifyingGlassIcon,
  FunnelIcon,
  CheckCircleIcon,
  XCircleIcon,
  GlobeAltIcon,
  ServerIcon,
  SignalIcon,
  PencilIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { routeApi } from '../services/api';

export default function RoutesTable({ domains, services }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterDomain, setFilterDomain] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Edit modal state
  const [editingRoute, setEditingRoute] = useState(null);
  const [editForm, setEditForm] = useState({
    subdomain: '',
    pathPrefix: '',
    type: 'HTTP',
    serviceUrl: '',
    enabled: true,
    tlsEnabled: true,
    websocket: false,
    stripPrefix: false,
  });

  // Update route mutation
  const updateRouteMutation = useMutation({
    mutationFn: async ({ routeId, data }) => {
      const response = await routeApi.updateRoute(routeId, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['domains']);
      setEditingRoute(null);
    },
  });

  // Open edit modal
  const handleEditRoute = (route) => {
    setEditForm({
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      serviceUrl: route.serviceUrl || '',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
    });
    setEditingRoute(route);
  };

  // Save route changes
  const handleSaveRoute = () => {
    if (!editingRoute) return;
    updateRouteMutation.mutate({
      routeId: editingRoute.id,
      data: editForm,
    });
  };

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
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                Actions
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
                    {route.type && route.type !== 'HTTP' && (
                      <span className={`px-2 py-0.5 text-xs rounded ${
                        route.type === 'TCP'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {route.type}
                      </span>
                    )}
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

                {/* Actions */}
                <td className="px-4 py-3">
                  <button
                    onClick={() => handleEditRoute(route)}
                    className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
                    title="Edit route"
                  >
                    <PencilIcon className="h-4 w-4" />
                  </button>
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

      {/* Edit Route Modal */}
      {editingRoute && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-lg mx-4">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-semibold text-white">Edit Route</h3>
              <button
                onClick={() => setEditingRoute(null)}
                className="p-1 text-gray-400 hover:text-white"
              >
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* Domain (read-only) */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Domain
                </label>
                <div className="px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-gray-400">
                  {editingRoute.domainName}
                </div>
              </div>

              {/* Subdomain */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Subdomain
                </label>
                <input
                  type="text"
                  value={editForm.subdomain}
                  onChange={(e) => setEditForm({ ...editForm, subdomain: e.target.value })}
                  placeholder="@ for root, or subdomain name"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Use @ for root domain, or enter subdomain (e.g., api, app.dev)
                </p>
              </div>

              {/* Path Prefix */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Path Prefix (optional)
                </label>
                <input
                  type="text"
                  value={editForm.pathPrefix}
                  onChange={(e) => setEditForm({ ...editForm, pathPrefix: e.target.value })}
                  placeholder="/api, /v1, etc."
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                />
              </div>

              {/* Route Type */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Route Type
                </label>
                <select
                  value={editForm.type}
                  onChange={(e) => setEditForm({ ...editForm, type: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="HTTP">HTTP/HTTPS</option>
                  <option value="TCP">TCP</option>
                  <option value="UDP">UDP</option>
                </select>
              </div>

              {/* Service URL */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Service URL
                </label>
                <input
                  type="text"
                  value={editForm.serviceUrl}
                  onChange={(e) => setEditForm({ ...editForm, serviceUrl: e.target.value })}
                  placeholder="http://service:8080"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                />
              </div>

              {/* Checkboxes */}
              <div className="grid grid-cols-2 gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.enabled}
                    onChange={(e) => setEditForm({ ...editForm, enabled: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">Enabled</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.tlsEnabled}
                    onChange={(e) => setEditForm({ ...editForm, tlsEnabled: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">TLS</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.websocket}
                    onChange={(e) => setEditForm({ ...editForm, websocket: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">WebSocket</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.stripPrefix}
                    onChange={(e) => setEditForm({ ...editForm, stripPrefix: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">Strip Prefix</span>
                </label>
              </div>

              {/* Preview */}
              <div className="p-3 bg-gray-900 rounded-lg">
                <div className="text-xs text-gray-500 mb-1">Preview</div>
                <div className="text-sm text-white font-mono">
                  {editForm.subdomain === '@'
                    ? editingRoute.domainName
                    : `${editForm.subdomain}.${editingRoute.domainName}`}
                  {editForm.pathPrefix && <span className="text-gray-500">{editForm.pathPrefix}</span>}
                  <span className="text-gray-600"> → </span>
                  <span className="text-orange-400">{editForm.serviceUrl || '...'}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setEditingRoute(null)}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveRoute}
                disabled={updateRouteMutation.isPending}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {updateRouteMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>

            {/* Error message */}
            {updateRouteMutation.isError && (
              <div className="mt-4 p-3 bg-red-500/20 border border-red-500/30 rounded-lg text-red-300 text-sm">
                {updateRouteMutation.error?.response?.data?.error || 'Failed to update route'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
