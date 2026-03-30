import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { routeApi } from '../../services/api';
import {
  PencilIcon,
  ShieldExclamationIcon,
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import type { Domain, Route, RouteType, WafMode, WafLevel } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';

interface RouteFormState {
  subdomain: string;
  pathPrefix: string;
  type: RouteType;
  enabled: boolean;
  tlsEnabled: boolean;
  websocket: boolean;
  stripPrefix: boolean;
  wafEnabled: boolean;
  wafMode: WafMode;
  wafLevel: WafLevel;
}

interface RoutesTabProps {
  domain: Domain;
  domainRoutes: Route[];
  setDomainRoutes: React.Dispatch<React.SetStateAction<Route[]>>;
}

const ROUTE_FORM_INITIAL: RouteFormState = {
  subdomain: '', pathPrefix: '', type: 'HTTP',
  enabled: true, tlsEnabled: true, websocket: false, stripPrefix: false,
  wafEnabled: false, wafMode: 'BLOCK', wafLevel: 'MEDIUM',
};

export default function RoutesTab({ domain, domainRoutes, setDomainRoutes }: RoutesTabProps) {
  const navigate = useNavigate();
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [routeForm, setRouteForm] = useState<RouteFormState>(ROUTE_FORM_INITIAL);

  const updateRouteMutation = useMutation({
    mutationFn: ({ routeId, data }: { routeId: string; data: RouteFormState }) => routeApi.updateRoute(routeId, data),
    onSuccess: () => {
      toast.success('Route updated');
      setEditingRoute(null);
      if (domain?.id) {
        routeApi.getRoutes({ domainId: domain.id })
          .then((res: AxiosResponse) => setDomainRoutes(res.data))
          .catch(() => {});
      }
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  const handleEditRoute = (route: Route): void => {
    setRouteForm({
      subdomain: route.subdomain || '@', pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      enabled: route.enabled !== false, tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false, stripPrefix: route.stripPrefix || false,
      wafEnabled: route.wafEnabled || false, wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
  };

  const handleSaveRoute = (): void => {
    if (!editingRoute) return;
    updateRouteMutation.mutate({ routeId: editingRoute.id, data: routeForm });
  };

  const getRouteBackendUrl = (route: Route): string => {
    if (route.service?.backends?.length) {
      return route.service.backends[0].url;
    }
    return route.serviceUrl || 'No backend configured';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-400">
          {domainRoutes.length} route{domainRoutes.length !== 1 ? 's' : ''} configured
        </p>
      </div>

      {domainRoutes.length === 0 ? (
        <div className="text-center py-8 text-gray-500">No routes configured for this domain</div>
      ) : (
        <div className="space-y-2">
          {domainRoutes.map((route) => {
            const fullDomain = route.subdomain === '@' ? domain.name : `${route.subdomain}.${domain.name}`;
            return (
              <div key={route.id} className="flex items-center justify-between p-3 bg-gray-700/50 rounded-lg group">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-cyan-400 font-mono">{fullDomain}</span>
                    {route.pathPrefix && <span className="text-xs text-gray-500">{route.pathPrefix}</span>}
                    {route.type !== 'HTTP' && (
                      <span className={`text-xs px-1.5 py-0.5 rounded ${route.type === 'TCP' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'}`}>{route.type}</span>
                    )}
                    {!route.enabled && <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">disabled</span>}
                    {route.wafEnabled && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 flex items-center gap-1">
                        <ShieldExclamationIcon className="h-3 w-3" />WAF
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-gray-500">&rarr; {getRouteBackendUrl(route)}</span>
                    {route.service && (
                      <button
                        onClick={() => navigate('/services', { state: { openServiceId: route.service?.id } })}
                        className="text-xs text-primary-400 hover:text-primary-300 flex items-center gap-0.5"
                        title="Edit in Services"
                      >
                        <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                        <span>{route.service.name}</span>
                      </button>
                    )}
                  </div>
                </div>
                <button onClick={() => handleEditRoute(route)} className="p-2 text-gray-400 hover:text-white hover:bg-gray-600 rounded-lg transition-colors" title="Edit route">
                  <PencilIcon className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Route Edit Modal — routing config only, no service URL */}
      {editingRoute && (
        <RouteEditModal
          routeForm={routeForm}
          setRouteForm={setRouteForm}
          editingRoute={editingRoute}
          onClose={() => setEditingRoute(null)}
          onSave={handleSaveRoute}
          isPending={updateRouteMutation.isPending}
        />
      )}
    </div>
  );
}

interface RouteEditModalProps {
  routeForm: RouteFormState;
  setRouteForm: React.Dispatch<React.SetStateAction<RouteFormState>>;
  editingRoute: Route;
  onClose: () => void;
  onSave: () => void;
  isPending: boolean;
}

function RouteEditModal({ routeForm, setRouteForm, editingRoute, onClose, onSave, isPending }: RouteEditModalProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
      <div className="bg-gray-800 rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-white">Edit Route</h3>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white"><XMarkIcon className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4">
          {/* Service URL — read-only info */}
          {editingRoute.service && (
            <div className="p-3 bg-gray-900/50 rounded-lg">
              <p className="text-xs text-gray-500 mb-1">Service: {editingRoute.service.name}</p>
              <p className="text-sm text-gray-300 font-mono">
                {editingRoute.service.backends?.length
                  ? editingRoute.service.backends[0].url
                  : editingRoute.serviceUrl}
              </p>
              <p className="text-xs text-gray-600 mt-1">To change the backend URL, edit the service in the Services page.</p>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Subdomain</label>
            <input type="text" value={routeForm.subdomain}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
              placeholder="@ for root, or subdomain name"
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Path Prefix</label>
            <input type="text" value={routeForm.pathPrefix}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
              placeholder="/api, /v1, etc."
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Route Type</label>
            <select value={routeForm.type}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRouteForm({ ...routeForm, type: e.target.value as RouteType })}
              className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500">
              <option value="HTTP">HTTP/HTTPS</option><option value="TCP">TCP</option><option value="UDP">UDP</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {(['enabled', 'tlsEnabled', 'websocket', 'stripPrefix'] as const).map((field) => (
              <label key={field} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={routeForm[field]}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, [field]: e.target.checked })}
                  className="rounded bg-gray-700 border-gray-600 text-primary-500" />
                <span className="text-sm text-gray-300">
                  {field === 'enabled' ? 'Enabled' : field === 'tlsEnabled' ? 'TLS' : field === 'websocket' ? 'WebSocket' : 'Strip Prefix'}
                </span>
              </label>
            ))}
          </div>
          {routeForm.type === 'HTTP' && (
            <div className="border-t border-gray-700 pt-4 mt-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldExclamationIcon className="h-5 w-5 text-amber-500" />
                  <span className="text-sm font-medium text-gray-300">WAF (Web Application Firewall)</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={routeForm.wafEnabled}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setRouteForm({ ...routeForm, wafEnabled: e.target.checked })}
                    className="sr-only peer" />
                  <div className="w-9 h-5 bg-gray-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                </label>
              </div>
              {routeForm.wafEnabled && (
                <div className="grid grid-cols-2 gap-3 pl-7">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Mode</label>
                    <select value={routeForm.wafMode}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRouteForm({ ...routeForm, wafMode: e.target.value as WafMode })}
                      className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500">
                      <option value="BLOCK">Block</option><option value="DETECT">Detect Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Security Level</label>
                    <select value={routeForm.wafLevel}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setRouteForm({ ...routeForm, wafLevel: e.target.value as WafLevel })}
                      className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500">
                      <option value="LOW">Low (PL1)</option><option value="MEDIUM">Medium (PL2)</option>
                      <option value="HIGH">High (PL3)</option><option value="PARANOID">Paranoid (PL4)</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs text-gray-500">
                      {routeForm.wafMode === 'BLOCK' ? 'Malicious requests will be blocked.' : 'Threats will be logged but not blocked.'}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={onClose} className="px-4 py-2 text-gray-400 hover:text-white transition-colors">Cancel</button>
          <button onClick={onSave} disabled={isPending}
            className="px-4 py-2 bg-primary-600 hover:bg-primary-500 text-white rounded-lg transition-colors disabled:opacity-50">
            {isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
