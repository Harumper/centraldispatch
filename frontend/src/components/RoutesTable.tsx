import { useState, useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { routeApi } from '../services/api';
import type { Domain, Service } from '../types/models';
import type { FlatRoute, EditFormState } from './routesTable/types';
import RouteRow from './routesTable/RouteRow';
import EditRouteModal from './routesTable/EditRouteModal';

interface RoutesTableProps {
  domains: Domain[] | undefined;
  services: Service[] | undefined;
}

export default function RoutesTable({ domains, services }: RoutesTableProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState<string>('');
  const [filterDomain, setFilterDomain] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  const [editingRoute, setEditingRoute] = useState<FlatRoute | null>(null);
  const [editForm, setEditForm] = useState<EditFormState>({
    subdomain: '', pathPrefix: '', type: 'HTTP',
    enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
    passHostHeader: true, wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
    responseTimeout: 0, idleTimeout: 0,
  });

  const updateRouteMutation = useMutation({
    mutationFn: async ({ routeId, data }: { routeId: string; data: EditFormState }) => {
      const response = await routeApi.updateRoute(routeId, data);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      setEditingRoute(null);
    },
  });

  const handleEditRoute = (route: FlatRoute) => {
    setEditForm({
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
      passHostHeader: route.passHostHeader !== false,
      wafEnabled: route.wafEnabled || false,
      wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
      responseTimeout: route.responseTimeout || 0,
      idleTimeout: route.idleTimeout || 0,
    });
    setEditingRoute(route);
  };

  const handleSaveRoute = () => {
    if (!editingRoute) return;
    updateRouteMutation.mutate({ routeId: editingRoute.id, data: editForm });
  };

  // Flatten all routes from domains
  const allRoutes = useMemo<FlatRoute[]>(() => {
    const routes: FlatRoute[] = [];
    domains?.forEach((domain) => {
      domain.routes?.forEach((route) => {
        routes.push({
          ...route,
          domainName: domain.name,
          domainProvider: domain.provider,
          fullDomain: route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`,
        });
      });
    });
    return routes;
  }, [domains]);

  // Filter routes
  const filteredRoutes = useMemo<FlatRoute[]>(() => {
    return allRoutes.filter((route) => {
      if (search) {
        const searchLower = search.toLowerCase();
        const matchesSearch =
          route.fullDomain.toLowerCase().includes(searchLower) ||
          route.serviceUrl?.toLowerCase().includes(searchLower) ||
          route.name?.toLowerCase().includes(searchLower);
        if (!matchesSearch) return false;
      }
      if (filterDomain && route.domainName !== filterDomain) return false;
      if (filterStatus === 'enabled' && route.enabled === false) return false;
      if (filterStatus === 'disabled' && route.enabled !== false) return false;
      return true;
    });
  }, [allRoutes, search, filterDomain, filterStatus]);

  const domainNames = useMemo<string[]>(() => {
    return [...new Set(domains?.map((d) => d.name) || [])].sort();
  }, [domains]);

  const routesByDomain = useMemo<Record<string, FlatRoute[]>>(() => {
    const grouped: Record<string, FlatRoute[]> = {};
    filteredRoutes.forEach((route) => {
      if (!grouped[route.domainName]) grouped[route.domainName] = [];
      grouped[route.domainName].push(route);
    });
    return grouped;
  }, [filteredRoutes]);

  return (
    <div className="h-full flex flex-col bg-surface-primary">
      {/* Header with filters */}
      <div className="p-4 border-b border-border space-y-3">
        <div className="flex items-center gap-4">
          <div className="relative flex-1 max-w-md">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-content-secondary" />
            <input
              type="text"
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              placeholder="Search routes..."
              className="w-full pl-10 pr-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary placeholder-content-muted focus:outline-none focus:border-primary-500"
            />
          </div>
          <select
            value={filterDomain}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFilterDomain(e.target.value)}
            className="px-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
          >
            <option value="">All Domains</option>
            {domainNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setFilterStatus(e.target.value)}
            className="px-4 py-2 bg-surface-secondary border border-border rounded-lg text-content-primary focus:outline-none focus:border-primary-500"
          >
            <option value="">All Status</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
        <div className="flex items-center gap-4 text-sm text-content-secondary">
          <span>{filteredRoutes.length} routes</span>
          <span>•</span>
          <span>{Object.keys(routesByDomain).length} domains</span>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full">
          <thead className="bg-surface-secondary sticky top-0">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Domain</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Subdomain</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Target</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Options</th>
              <th className="px-4 py-3 text-left text-xs font-medium text-content-secondary uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filteredRoutes.map((route, idx) => (
              <RouteRow key={route.id || idx} route={route} idx={idx} onEdit={handleEditRoute} />
            ))}
          </tbody>
        </table>
        {filteredRoutes.length === 0 && (
          <div className="flex items-center justify-center h-40 text-content-muted">No routes found</div>
        )}
      </div>

      {/* Edit Route Modal */}
      {editingRoute && (
        <EditRouteModal
          editingRoute={editingRoute}
          editForm={editForm}
          setEditForm={setEditForm}
          onClose={() => setEditingRoute(null)}
          onSave={handleSaveRoute}
          updateRouteMutation={updateRouteMutation}
        />
      )}
    </div>
  );
}
