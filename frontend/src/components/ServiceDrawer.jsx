import { useState, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi, routeApi, domainApi } from '../services/api';
import {
  XMarkIcon,
  PencilIcon,
  TrashIcon,
  PlusIcon,
  CheckIcon,
  ArrowPathIcon,
  ServerIcon,
  GlobeAltIcon,
  ScaleIcon,
  ShieldCheckIcon,
  ShieldExclamationIcon,
  SignalIcon,
  SignalSlashIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  LockClosedIcon,
  LockOpenIcon,
} from '@heroicons/react/24/outline';

export default function ServiceDrawer({ service, isOpen, onClose, onRefresh }) {
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState('info');
  const [isEditing, setIsEditing] = useState(false);
  const [editingRoute, setEditingRoute] = useState(null);
  const [showAddRoute, setShowAddRoute] = useState(false);

  // Service edit form
  const [serviceForm, setServiceForm] = useState({
    name: '',
    description: '',
    host: '',
    port: 80,
    protocol: 'http',
    healthEndpoint: '',
    environment: '',
    tags: '',
  });

  // Route edit form
  const [routeForm, setRouteForm] = useState({
    domainId: '',
    subdomain: '@',
    pathPrefix: '',
    type: 'HTTP',
    serviceUrl: '',
    enabled: true,
    tlsEnabled: true,
    websocket: false,
    stripPrefix: false,
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
  });

  // Fetch domains for adding routes
  const { data: domains } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
    enabled: isOpen,
  });

  // Initialize forms when service changes
  useEffect(() => {
    if (service) {
      setServiceForm({
        name: service.name || '',
        description: service.description || '',
        host: service.host || '',
        port: service.port || 80,
        protocol: service.protocol || 'http',
        healthEndpoint: service.healthEndpoint || '',
        environment: service.environment || '',
        tags: service.tags?.join(', ') || '',
      });
    }
  }, [service]);

  // Mutations
  const updateServiceMutation = useMutation({
    mutationFn: ({ id, data }) => serviceApi.updateService(id, data),
    onSuccess: () => {
      toast.success('Service updated');
      queryClient.invalidateQueries(['services']);
      setIsEditing(false);
      onRefresh?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update service');
    },
  });

  const healthCheckMutation = useMutation({
    mutationFn: (id) => serviceApi.checkHealth(id),
    onSuccess: (data) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries(['services']);
      onRefresh?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const createRouteMutation = useMutation({
    mutationFn: (data) => routeApi.createRoute(data),
    onSuccess: () => {
      toast.success('Route created');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['routes']);
      setShowAddRoute(false);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create route');
    },
  });

  const updateRouteMutation = useMutation({
    mutationFn: ({ id, data }) => routeApi.updateRoute(id, data),
    onSuccess: () => {
      toast.success('Route updated');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['routes']);
      setEditingRoute(null);
      resetRouteForm();
      onRefresh?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  const deleteRouteMutation = useMutation({
    mutationFn: (id) => routeApi.deleteRoute(id),
    onSuccess: () => {
      toast.success('Route deleted');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['routes']);
      onRefresh?.();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete route');
    },
  });

  const toggleRouteMutation = useMutation({
    mutationFn: (id) => routeApi.toggleRoute(id),
    onSuccess: () => {
      toast.success('Route toggled');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['routes']);
      onRefresh?.();
    },
  });

  const resetRouteForm = () => {
    setRouteForm({
      domainId: '',
      subdomain: '@',
      pathPrefix: '',
      type: 'HTTP',
      serviceUrl: '',
      enabled: true,
      tlsEnabled: true,
      websocket: false,
      stripPrefix: false,
      wafEnabled: false,
      wafMode: 'BLOCK',
      wafLevel: 'MEDIUM',
    });
  };

  const handleSaveService = () => {
    const data = {
      name: serviceForm.name,
      description: serviceForm.description,
      host: serviceForm.host,
      port: parseInt(serviceForm.port, 10),
      protocol: serviceForm.protocol,
      healthEndpoint: serviceForm.healthEndpoint,
      environment: serviceForm.environment,
      tags: serviceForm.tags
        ? serviceForm.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
    };
    updateServiceMutation.mutate({ id: service.id, data });
  };

  const handleEditRoute = (route) => {
    setRouteForm({
      domainId: route.domainId || '',
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      serviceUrl: route.serviceUrl || '',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
      wafEnabled: route.wafEnabled || false,
      wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
    setShowAddRoute(false);
  };

  const handleSaveRoute = () => {
    const serviceUrl = service.loadBalancer
      ? service.backends?.[0]?.url
      : `${service.protocol}://${service.host}:${service.port}`;

    const data = {
      ...routeForm,
      serviceUrl: routeForm.serviceUrl || serviceUrl,
      serviceName: service.name,
      serviceId: service.id,
    };

    if (editingRoute) {
      updateRouteMutation.mutate({ id: editingRoute.id, data });
    } else {
      const domainName = domains?.find(d => d.id === routeForm.domainId)?.name || '';
      data.name = `${routeForm.subdomain === '@' ? '' : routeForm.subdomain + '.'}${domainName} -> ${service.name}`;
      createRouteMutation.mutate(data);
    }
  };

  const handleAddRoute = () => {
    const serviceUrl = service.loadBalancer
      ? service.backends?.[0]?.url
      : `${service.protocol}://${service.host}:${service.port}`;

    resetRouteForm();
    setRouteForm(prev => ({
      ...prev,
      serviceUrl,
    }));
    setEditingRoute(null);
    setShowAddRoute(true);
  };

  const getServiceUrl = () => {
    if (service?.loadBalancer && service?.backends?.length > 0) {
      return service.backends[0].url;
    }
    return `${service?.protocol || 'http'}://${service?.host || ''}:${service?.port || 80}`;
  };

  if (!isOpen || !service) return null;

  const statusColors = {
    ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
    OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
    UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
    MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 z-40"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed right-0 top-0 h-full w-full max-w-lg bg-gray-800 border-l border-gray-700 z-50 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="p-4 border-b border-gray-700 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${
              service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'
            }`}>
              <ServerIcon className={`h-5 w-5 ${
                service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'
              }`} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{service.name}</h2>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded border ${statusColors[service.status]}`}>
                  {service.status}
                </span>
                {service.loadBalancer && (
                  <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/50">
                    <ScaleIcon className="h-3 w-3 inline mr-1" />
                    Load Balancer
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => healthCheckMutation.mutate(service.id)}
              disabled={healthCheckMutation.isPending}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg"
              title="Health Check"
            >
              <ArrowPathIcon className={`h-5 w-5 ${healthCheckMutation.isPending ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Section: Service Info */}
          <div className="border-b border-gray-700">
            <button
              onClick={() => setActiveSection(activeSection === 'info' ? '' : 'info')}
              className="w-full flex items-center justify-between p-4 hover:bg-gray-750"
            >
              <div className="flex items-center gap-2">
                {activeSection === 'info' ? (
                  <ChevronDownIcon className="h-4 w-4 text-gray-400" />
                ) : (
                  <ChevronRightIcon className="h-4 w-4 text-gray-400" />
                )}
                <ServerIcon className="h-4 w-4 text-gray-400" />
                <span className="text-white font-medium">Informations</span>
              </div>
              {!isEditing && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsEditing(true);
                    setActiveSection('info');
                  }}
                  className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
                >
                  <PencilIcon className="h-4 w-4" />
                </button>
              )}
            </button>

            {activeSection === 'info' && (
              <div className="p-4 pt-0 space-y-4">
                {isEditing ? (
                  <>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Nom</label>
                      <input
                        type="text"
                        value={serviceForm.name}
                        onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Description</label>
                      <input
                        type="text"
                        value={serviceForm.description}
                        onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      />
                    </div>
                    {!service.loadBalancer && (
                      <div className="grid grid-cols-3 gap-3">
                        <div className="col-span-2">
                          <label className="block text-sm text-gray-400 mb-1">Host/IP</label>
                          <input
                            type="text"
                            value={serviceForm.host}
                            onChange={(e) => setServiceForm({ ...serviceForm, host: e.target.value })}
                            className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-sm text-gray-400 mb-1">Port</label>
                          <input
                            type="number"
                            value={serviceForm.port}
                            onChange={(e) => setServiceForm({ ...serviceForm, port: e.target.value })}
                            className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                          />
                        </div>
                      </div>
                    )}
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Protocol</label>
                      <select
                        value={serviceForm.protocol}
                        onChange={(e) => setServiceForm({ ...serviceForm, protocol: e.target.value })}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      >
                        <option value="http">HTTP</option>
                        <option value="https">HTTPS</option>
                        <option value="h2c">H2C</option>
                        <option value="tcp">TCP</option>
                        <option value="udp">UDP</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Health Endpoint</label>
                      <input
                        type="text"
                        value={serviceForm.healthEndpoint}
                        onChange={(e) => setServiceForm({ ...serviceForm, healthEndpoint: e.target.value })}
                        placeholder="/health"
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Environnement</label>
                      <select
                        value={serviceForm.environment}
                        onChange={(e) => setServiceForm({ ...serviceForm, environment: e.target.value })}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      >
                        <option value="">Non specifie</option>
                        <option value="production">Production</option>
                        <option value="staging">Staging</option>
                        <option value="development">Development</option>
                        <option value="testing">Testing</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-1">Tags</label>
                      <input
                        type="text"
                        value={serviceForm.tags}
                        onChange={(e) => setServiceForm({ ...serviceForm, tags: e.target.value })}
                        placeholder="api, backend, nodejs"
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => {
                          setIsEditing(false);
                          setServiceForm({
                            name: service.name || '',
                            description: service.description || '',
                            host: service.host || '',
                            port: service.port || 80,
                            protocol: service.protocol || 'http',
                            healthEndpoint: service.healthEndpoint || '',
                            environment: service.environment || '',
                            tags: service.tags?.join(', ') || '',
                          });
                        }}
                        className="px-3 py-1.5 text-gray-400 hover:text-white text-sm"
                      >
                        Annuler
                      </button>
                      <button
                        onClick={handleSaveService}
                        disabled={updateServiceMutation.isPending}
                        className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm disabled:opacity-50"
                      >
                        {updateServiceMutation.isPending ? 'Saving...' : 'Enregistrer'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    {service.description && (
                      <p className="text-gray-400 text-sm">{service.description}</p>
                    )}
                    <div className="p-3 bg-gray-900/50 rounded-lg">
                      <p className="text-xs text-gray-500 mb-1">Backend URL</p>
                      <p className="text-white font-mono text-sm">{getServiceUrl()}</p>
                    </div>
                    {service.environment && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-gray-500">Environment:</span>
                        <span className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300">
                          {service.environment}
                        </span>
                      </div>
                    )}
                    {service.tags?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {service.tags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {service.lastCheckedAt && (
                      <p className="text-xs text-gray-500">
                        Last health check: {new Date(service.lastCheckedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section: Backends (for load balancer) */}
          {service.loadBalancer && (
            <div className="border-b border-gray-700">
              <button
                onClick={() => setActiveSection(activeSection === 'backends' ? '' : 'backends')}
                className="w-full flex items-center justify-between p-4 hover:bg-gray-750"
              >
                <div className="flex items-center gap-2">
                  {activeSection === 'backends' ? (
                    <ChevronDownIcon className="h-4 w-4 text-gray-400" />
                  ) : (
                    <ChevronRightIcon className="h-4 w-4 text-gray-400" />
                  )}
                  <ScaleIcon className="h-4 w-4 text-purple-400" />
                  <span className="text-white font-medium">Backends</span>
                  <span className="text-xs text-gray-500">({service.backends?.length || 0})</span>
                </div>
              </button>

              {activeSection === 'backends' && (
                <div className="p-4 pt-0 space-y-2">
                  <div className="text-xs text-gray-500 mb-2">
                    Strategy: {service.lbStrategy?.toLowerCase().replace('_', ' ')}
                  </div>
                  {service.backends?.map((backend, idx) => (
                    <div key={backend.id || idx} className="flex items-center gap-3 p-3 bg-gray-900/50 rounded-lg">
                      <span className={`w-2 h-2 rounded-full ${
                        backend.healthy !== false ? 'bg-green-400' : 'bg-red-400'
                      }`} />
                      <span className="text-white font-mono text-sm flex-1">{backend.url}</span>
                      {service.lbStrategy === 'WEIGHTED' && backend.weight && (
                        <span className="text-xs text-gray-500">weight: {backend.weight}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section: Routes */}
          <div className="border-b border-gray-700">
            <button
              onClick={() => setActiveSection(activeSection === 'routes' ? '' : 'routes')}
              className="w-full flex items-center justify-between p-4 hover:bg-gray-750"
            >
              <div className="flex items-center gap-2">
                {activeSection === 'routes' ? (
                  <ChevronDownIcon className="h-4 w-4 text-gray-400" />
                ) : (
                  <ChevronRightIcon className="h-4 w-4 text-gray-400" />
                )}
                <GlobeAltIcon className="h-4 w-4 text-cyan-400" />
                <span className="text-white font-medium">Routes</span>
                <span className="text-xs text-gray-500">({service.routes?.length || 0})</span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleAddRoute();
                  setActiveSection('routes');
                }}
                className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
                title="Add route"
              >
                <PlusIcon className="h-4 w-4" />
              </button>
            </button>

            {activeSection === 'routes' && (
              <div className="p-4 pt-0 space-y-3">
                {/* Add/Edit Route Form */}
                {(showAddRoute || editingRoute) && (
                  <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-600 space-y-3">
                    <h4 className="text-white font-medium text-sm">
                      {editingRoute ? 'Modifier la route' : 'Nouvelle route'}
                    </h4>

                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Domaine</label>
                      <select
                        value={routeForm.domainId}
                        onChange={(e) => setRouteForm({ ...routeForm, domainId: e.target.value })}
                        disabled={!!editingRoute}
                        className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm disabled:opacity-50"
                      >
                        <option value="">Selectionner un domaine</option>
                        {domains?.map((domain) => (
                          <option key={domain.id} value={domain.id}>
                            {domain.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Sous-domaine</label>
                        <input
                          type="text"
                          value={routeForm.subdomain}
                          onChange={(e) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
                          placeholder="@ ou api, www..."
                          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Type</label>
                        <select
                          value={routeForm.type}
                          onChange={(e) => setRouteForm({ ...routeForm, type: e.target.value })}
                          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        >
                          <option value="HTTP">HTTP</option>
                          <option value="TCP">TCP</option>
                          <option value="UDP">UDP</option>
                        </select>
                      </div>
                    </div>

                    {routeForm.type === 'HTTP' && (
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Path Prefix</label>
                        <input
                          type="text"
                          value={routeForm.pathPrefix}
                          onChange={(e) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
                          placeholder="/api, /v1..."
                          className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded text-white text-sm"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={routeForm.enabled}
                          onChange={(e) => setRouteForm({ ...routeForm, enabled: e.target.checked })}
                          className="rounded bg-gray-700 border-gray-600 text-primary-500 text-sm"
                        />
                        <span className="text-xs text-gray-300">Active</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={routeForm.tlsEnabled}
                          onChange={(e) => setRouteForm({ ...routeForm, tlsEnabled: e.target.checked })}
                          className="rounded bg-gray-700 border-gray-600 text-green-500 text-sm"
                        />
                        <span className="text-xs text-gray-300">TLS</span>
                      </label>
                      {routeForm.type === 'HTTP' && (
                        <>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={routeForm.websocket}
                              onChange={(e) => setRouteForm({ ...routeForm, websocket: e.target.checked })}
                              className="rounded bg-gray-700 border-gray-600 text-primary-500 text-sm"
                            />
                            <span className="text-xs text-gray-300">WebSocket</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={routeForm.wafEnabled}
                              onChange={(e) => setRouteForm({ ...routeForm, wafEnabled: e.target.checked })}
                              className="rounded bg-gray-700 border-gray-600 text-amber-500 text-sm"
                            />
                            <span className="text-xs text-gray-300">WAF</span>
                          </label>
                        </>
                      )}
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        onClick={() => {
                          setShowAddRoute(false);
                          setEditingRoute(null);
                          resetRouteForm();
                        }}
                        className="px-3 py-1.5 text-gray-400 hover:text-white text-sm"
                      >
                        Annuler
                      </button>
                      <button
                        onClick={handleSaveRoute}
                        disabled={!routeForm.domainId || createRouteMutation.isPending || updateRouteMutation.isPending}
                        className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded text-sm disabled:opacity-50"
                      >
                        {createRouteMutation.isPending || updateRouteMutation.isPending ? 'Saving...' : 'Enregistrer'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Existing Routes */}
                {service.routes?.length > 0 ? (
                  service.routes.map((route) => {
                    const fullDomain = route.subdomain === '@'
                      ? route.domain?.name
                      : `${route.subdomain}.${route.domain?.name}`;

                    return (
                      <div
                        key={route.id}
                        className={`p-3 rounded-lg border ${
                          route.enabled
                            ? 'bg-gray-900/50 border-gray-700'
                            : 'bg-gray-900/30 border-gray-700/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-cyan-400 font-mono text-sm">
                                {fullDomain}
                              </span>
                              {route.pathPrefix && (
                                <span className="text-gray-500 font-mono text-xs">
                                  {route.pathPrefix}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {route.type && route.type !== 'HTTP' && (
                                <span className={`text-xs px-1.5 py-0.5 rounded ${
                                  route.type === 'TCP' ? 'bg-blue-500/20 text-blue-300' : 'bg-amber-500/20 text-amber-300'
                                }`}>
                                  {route.type}
                                </span>
                              )}
                              {route.tlsEnabled ? (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-green-500/20 text-green-300">
                                  <LockClosedIcon className="h-3 w-3 inline mr-0.5" />
                                  TLS
                                </span>
                              ) : (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-gray-500/20 text-gray-400">
                                  <LockOpenIcon className="h-3 w-3 inline mr-0.5" />
                                  No TLS
                                </span>
                              )}
                              {route.wafEnabled && (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                  <ShieldExclamationIcon className="h-3 w-3 inline mr-0.5" />
                                  WAF
                                </span>
                              )}
                              {route.websocket && (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">
                                  WS
                                </span>
                              )}
                              {!route.enabled && (
                                <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                                  Disabled
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => toggleRouteMutation.mutate(route.id)}
                              className={`p-1.5 rounded hover:bg-gray-700 ${
                                route.enabled ? 'text-green-400' : 'text-gray-500'
                              }`}
                              title={route.enabled ? 'Disable' : 'Enable'}
                            >
                              {route.enabled ? (
                                <SignalIcon className="h-4 w-4" />
                              ) : (
                                <SignalSlashIcon className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              onClick={() => handleEditRoute(route)}
                              className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
                            >
                              <PencilIcon className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => {
                                if (confirm('Supprimer cette route ?')) {
                                  deleteRouteMutation.mutate(route.id);
                                }
                              }}
                              className="p-1.5 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : !showAddRoute && (
                  <div className="text-center py-6">
                    <GlobeAltIcon className="h-8 w-8 text-gray-600 mx-auto mb-2" />
                    <p className="text-gray-500 text-sm">Aucune route</p>
                    <button
                      onClick={handleAddRoute}
                      className="mt-2 text-primary-400 hover:text-primary-300 text-sm"
                    >
                      Ajouter une route
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
