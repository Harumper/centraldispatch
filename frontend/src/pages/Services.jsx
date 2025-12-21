import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi, domainApi, routeApi } from '../services/api';
import {
  PlusIcon,
  TrashIcon,
  CogIcon,
  ArrowPathIcon,
  ServerIcon,
  SignalIcon,
  SignalSlashIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GlobeAltIcon,
  LockClosedIcon,
  LockOpenIcon,
  ShieldCheckIcon,
  PencilIcon,
  XMarkIcon,
  ScaleIcon,
  ShieldExclamationIcon,
} from '@heroicons/react/24/outline';

// Composant Accordéon pour un groupe de services
function ServiceGroup({ title, icon, services, isExpanded, onToggle, children }) {
  const onlineCount = services.filter(s => s.status === 'ONLINE').length;
  const totalCount = services.length;
  const hasSecure = services.some(s => s.routes?.some(r => r.tlsEnabled));

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
      {/* Header de l'accordéon */}
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-gray-750 transition-colors"
      >
        <div className="flex items-center gap-3">
          {isExpanded ? (
            <ChevronDownIcon className="h-5 w-5 text-gray-400" />
          ) : (
            <ChevronRightIcon className="h-5 w-5 text-gray-400" />
          )}
          {icon}
          <span className="text-white font-medium">{title}</span>
          {hasSecure && (
            <LockClosedIcon className="h-4 w-4 text-green-400" title="Services sécurisés (TLS)" />
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-sm px-2 py-1 rounded ${
            onlineCount === totalCount
              ? 'bg-green-500/20 text-green-400'
              : onlineCount > 0
                ? 'bg-yellow-500/20 text-yellow-400'
                : 'bg-red-500/20 text-red-400'
          }`}>
            {onlineCount}/{totalCount} online
          </span>
        </div>
      </button>

      {/* Contenu de l'accordéon */}
      {isExpanded && (
        <div className="border-t border-gray-700 p-4 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}

// Composant carte service individuelle
function ServiceCard({ service, onEdit, onDelete, onHealthCheck, isHealthChecking, onEditRoute }) {
  const statusColors = {
    ONLINE: 'bg-green-500/20 text-green-300',
    OFFLINE: 'bg-red-500/20 text-red-300',
    UNKNOWN: 'bg-gray-500/20 text-gray-300',
    MAINTENANCE: 'bg-yellow-500/20 text-yellow-300',
  };

  // Vérifier si le service a des routes sécurisées
  const hasSecureRoutes = service.routes?.some(r => r.tlsEnabled);
  const certificateTypes = [...new Set(service.routes?.map(r => r.domain?.certificateType).filter(Boolean))];

  const getCertIcon = () => {
    if (!hasSecureRoutes) {
      return <LockOpenIcon className="h-4 w-4 text-gray-500" title="Pas de TLS" />;
    }
    if (certificateTypes.includes('LETSENCRYPT')) {
      return <ShieldCheckIcon className="h-4 w-4 text-green-400" title="Let's Encrypt" />;
    }
    if (certificateTypes.includes('MKCERT')) {
      return <LockClosedIcon className="h-4 w-4 text-blue-400" title="mkcert (local)" />;
    }
    return <LockClosedIcon className="h-4 w-4 text-green-400" title="TLS activé" />;
  };

  return (
    <div className="bg-gray-900/50 rounded-lg p-4 border border-gray-700/50 hover:border-gray-600 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex items-start">
          <div className={`p-2 rounded-lg mr-3 ${
            service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'
          }`}>
            <ServerIcon className={`h-5 w-5 ${
              service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'
            }`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-white font-medium">{service.name}</h3>
              {getCertIcon()}
              <span className={`text-xs px-2 py-0.5 rounded ${statusColors[service.status]}`}>
                {service.status}
              </span>
            </div>
            {service.description && (
              <p className="text-gray-400 text-sm mt-0.5">{service.description}</p>
            )}
            <div className="flex gap-4 mt-2 text-sm text-gray-400">
              {service.loadBalancer ? (
                <span className="flex items-center gap-1">
                  <ScaleIcon className="h-3 w-3 text-purple-400" />
                  <span className="text-xs text-purple-400">
                    {service.backends?.length || 0} backends ({service.lbStrategy?.toLowerCase().replace('_', ' ')})
                  </span>
                </span>
              ) : (
                <span className="flex items-center font-mono text-xs">
                  {service.status === 'ONLINE' ? (
                    <SignalIcon className="h-3 w-3 mr-1 text-green-400" />
                  ) : (
                    <SignalSlashIcon className="h-3 w-3 mr-1 text-red-400" />
                  )}
                  {service.protocol}://{service.host}:{service.port}
                </span>
              )}
              {service.environment && (
                <span className="px-2 py-0.5 bg-gray-700 rounded text-xs">
                  {service.environment}
                </span>
              )}
              <span className="text-xs">{service._count?.routes || service.routes?.length || 0} routes</span>
            </div>
            {/* Load balancer backends */}
            {service.loadBalancer && service.backends?.length > 0 && (
              <div className="mt-2 space-y-1">
                {service.backends.map((backend, idx) => (
                  <div key={backend.id || idx} className="flex items-center gap-2 text-xs font-mono">
                    <span className={`w-2 h-2 rounded-full ${backend.healthy !== false ? 'bg-green-400' : 'bg-red-400'}`} />
                    <span className="text-gray-400">{backend.url}</span>
                    {service.lbStrategy === 'WEIGHTED' && backend.weight && (
                      <span className="text-gray-500">w:{backend.weight}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            {service.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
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
            {/* Routes avec domaine complet */}
            {service.routes?.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-700/50">
                <p className="text-xs text-gray-500 mb-2">Routes:</p>
                <div className="space-y-1">
                  {service.routes.map((route) => {
                    const fullDomain = route.subdomain === '@'
                      ? route.domain?.name
                      : `${route.subdomain}.${route.domain?.name}`;
                    return (
                      <div key={route.id} className="flex items-center justify-between group">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-cyan-400 font-mono">
                            {fullDomain || 'N/A'}
                          </span>
                          {route.pathPrefix && (
                            <span className="text-xs text-gray-500">{route.pathPrefix}</span>
                          )}
                          {route.type && route.type !== 'HTTP' && (
                            <span className={`text-xs px-1.5 py-0.5 rounded ${
                              route.type === 'TCP' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-amber-500/20 text-amber-300'
                            }`}>
                              {route.type}
                            </span>
                          )}
                          {!route.enabled && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                              disabled
                            </span>
                          )}
                          {route.wafEnabled && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 flex items-center gap-1" title={`WAF: ${route.wafMode} (${route.wafLevel})`}>
                              <ShieldExclamationIcon className="h-3 w-3" />
                              WAF
                            </span>
                          )}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditRoute(route);
                          }}
                          className="p-1 text-gray-500 hover:text-white hover:bg-gray-700 rounded opacity-0 group-hover:opacity-100 transition-all"
                          title="Edit route"
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {service.lastCheckedAt && (
              <p className="text-xs text-gray-500 mt-2">
                Last checked: {new Date(service.lastCheckedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => onHealthCheck(service.id)}
            disabled={isHealthChecking}
            className="p-2 text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
            title="Check Health"
          >
            <ArrowPathIcon className={`h-4 w-4 ${isHealthChecking ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => onEdit(service)}
            className="p-2 text-gray-400 hover:bg-gray-700 rounded-lg transition-colors"
            title="Edit"
          >
            <CogIcon className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              if (confirm('Delete this service?')) {
                onDelete(service.id);
              }
            }}
            className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
            title="Delete"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Services() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    host: '',
    port: 80,
    protocol: 'http',
    healthEndpoint: '',
    environment: '',
    tags: '',
    // Load balancer settings
    loadBalancer: false,
    lbStrategy: 'ROUND_ROBIN',
    lbStickySessions: false,
    lbCookieName: '',
    lbHealthCheck: true,
    lbHealthPath: '/health',
    lbHealthInterval: '10s',
    lbHealthTimeout: '3s',
    lbPassHostHeader: true,
    backends: [{ url: '', weight: 1 }],
  });

  // Route editing state
  const [editingRoute, setEditingRoute] = useState(null);
  const [routeForm, setRouteForm] = useState({
    subdomain: '',
    pathPrefix: '',
    type: 'HTTP',
    serviceUrl: '',
    enabled: true,
    tlsEnabled: true,
    websocket: false,
    stripPrefix: false,
    // WAF settings
    wafEnabled: false,
    wafMode: 'BLOCK',
    wafLevel: 'MEDIUM',
  });

  // Fetch services with routes included
  const { data: services, isLoading } = useQuery({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices({ includeRoutes: true }).then((res) => res.data),
  });

  // Fetch domains for grouping
  const { data: domains } = useQuery({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res) => res.data),
  });

  // Grouper les services par domaine
  const groupedServices = useMemo(() => {
    if (!services) return { byDomain: {}, orphans: [] };

    const byDomain = {};
    const orphans = [];

    services.forEach(service => {
      const serviceRoutes = service.routes || [];

      if (serviceRoutes.length === 0) {
        orphans.push(service);
      } else {
        // Grouper par domaine unique
        const domainIds = [...new Set(serviceRoutes.map(r => r.domainId))];

        domainIds.forEach(domainId => {
          if (!byDomain[domainId]) {
            const domain = domains?.find(d => d.id === domainId);
            byDomain[domainId] = {
              domain,
              domainName: domain?.name || 'Unknown Domain',
              services: [],
            };
          }
          // Éviter les doublons
          if (!byDomain[domainId].services.find(s => s.id === service.id)) {
            byDomain[domainId].services.push(service);
          }
        });
      }
    });

    return { byDomain, orphans };
  }, [services, domains]);

  // Trier les groupes par nom de domaine
  const sortedDomainGroups = useMemo(() => {
    return Object.entries(groupedServices.byDomain)
      .sort(([, a], [, b]) => a.domainName.localeCompare(b.domainName));
  }, [groupedServices.byDomain]);

  const toggleGroup = (groupId) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  const expandAll = () => {
    const allIds = [...sortedDomainGroups.map(([id]) => id), 'orphans'];
    setExpandedGroups(new Set(allIds));
  };

  const collapseAll = () => {
    setExpandedGroups(new Set());
  };

  const createMutation = useMutation({
    mutationFn: (data) => serviceApi.createService(data),
    onSuccess: () => {
      toast.success('Service created');
      queryClient.invalidateQueries(['services']);
      setShowModal(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to create');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => serviceApi.updateService(id, data),
    onSuccess: () => {
      toast.success('Service updated');
      queryClient.invalidateQueries(['services']);
      setShowModal(false);
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => serviceApi.deleteService(id),
    onSuccess: () => {
      toast.success('Service deleted');
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to delete');
    },
  });

  const healthCheckMutation = useMutation({
    mutationFn: (id) => serviceApi.checkHealth(id),
    onSuccess: (data) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const checkAllHealthMutation = useMutation({
    mutationFn: () => serviceApi.checkAllHealth(),
    onSuccess: (data) => {
      const online = data.data.filter((s) => s.status === 'ONLINE').length;
      toast.success(`Health check complete: ${online}/${data.data.length} online`);
      queryClient.invalidateQueries(['services']);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  // Route update mutation
  const updateRouteMutation = useMutation({
    mutationFn: async ({ routeId, data }) => {
      const response = await routeApi.updateRoute(routeId, data);
      return response.data;
    },
    onSuccess: () => {
      toast.success('Route updated');
      queryClient.invalidateQueries(['services']);
      queryClient.invalidateQueries(['domains']);
      setEditingRoute(null);
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Failed to update route');
    },
  });

  // Open route edit modal
  const handleEditRoute = (route) => {
    setRouteForm({
      subdomain: route.subdomain || '@',
      pathPrefix: route.pathPrefix || '',
      type: route.type || 'HTTP',
      serviceUrl: route.serviceUrl || '',
      enabled: route.enabled !== false,
      tlsEnabled: route.tlsEnabled !== false,
      websocket: route.websocket || false,
      stripPrefix: route.stripPrefix || false,
      // WAF settings
      wafEnabled: route.wafEnabled || false,
      wafMode: route.wafMode || 'BLOCK',
      wafLevel: route.wafLevel || 'MEDIUM',
    });
    setEditingRoute(route);
  };

  // Save route changes
  const handleSaveRoute = () => {
    if (!editingRoute) return;
    updateRouteMutation.mutate({
      routeId: editingRoute.id,
      data: routeForm,
    });
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      host: '',
      port: 80,
      protocol: 'http',
      healthEndpoint: '',
      environment: '',
      tags: '',
      // Load balancer settings
      loadBalancer: false,
      lbStrategy: 'ROUND_ROBIN',
      lbStickySessions: false,
      lbCookieName: '',
      lbHealthCheck: true,
      lbHealthPath: '/health',
      lbHealthInterval: '10s',
      lbHealthTimeout: '3s',
      lbPassHostHeader: true,
      backends: [{ url: '', weight: 1 }],
    });
    setEditingService(null);
  };

  const handleEdit = (service) => {
    setEditingService(service);
    setFormData({
      name: service.name,
      description: service.description || '',
      host: service.host || '',
      port: service.port || 80,
      protocol: service.protocol,
      healthEndpoint: service.healthEndpoint || '',
      environment: service.environment || '',
      tags: service.tags?.join(', ') || '',
      // Load balancer settings
      loadBalancer: service.loadBalancer || false,
      lbStrategy: service.lbStrategy || 'ROUND_ROBIN',
      lbStickySessions: service.lbStickySessions || false,
      lbCookieName: service.lbCookieName || '',
      lbHealthCheck: service.lbHealthCheck !== false,
      lbHealthPath: service.lbHealthPath || '/health',
      lbHealthInterval: service.lbHealthInterval || '10s',
      lbHealthTimeout: service.lbHealthTimeout || '3s',
      lbPassHostHeader: service.lbPassHostHeader !== false,
      backends: service.backends?.length > 0
        ? service.backends.map(b => ({ url: b.url, weight: b.weight || 1 }))
        : [{ url: '', weight: 1 }],
    });
    setShowModal(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const data = {
      name: formData.name,
      description: formData.description,
      protocol: formData.protocol,
      healthEndpoint: formData.healthEndpoint,
      environment: formData.environment,
      tags: formData.tags
        ? formData.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
      // Load balancer settings
      loadBalancer: formData.loadBalancer,
      lbStrategy: formData.lbStrategy,
      lbStickySessions: formData.lbStickySessions,
      lbCookieName: formData.lbCookieName || null,
      lbHealthCheck: formData.lbHealthCheck,
      lbHealthPath: formData.lbHealthPath || null,
      lbHealthInterval: formData.lbHealthInterval,
      lbHealthTimeout: formData.lbHealthTimeout,
      lbPassHostHeader: formData.lbPassHostHeader,
    };

    // Add host/port for single backend or backends for LB
    if (formData.loadBalancer) {
      data.backends = formData.backends.filter(b => b.url.trim());
    } else {
      data.host = formData.host;
      data.port = parseInt(formData.port, 10);
    }

    if (editingService) {
      updateMutation.mutate({ id: editingService.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Services</h1>
          <p className="text-gray-400 mt-1">Manage your backend services and applications</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={collapseAll}
            className="px-3 py-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors text-sm"
            title="Collapse all"
          >
            Replier tout
          </button>
          <button
            onClick={expandAll}
            className="px-3 py-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors text-sm"
            title="Expand all"
          >
            Déplier tout
          </button>
          <button
            onClick={() => checkAllHealthMutation.mutate()}
            disabled={checkAllHealthMutation.isPending}
            className="flex items-center px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 transition-colors text-white disabled:opacity-50"
          >
            <ArrowPathIcon className={`h-5 w-5 mr-2 ${checkAllHealthMutation.isPending ? 'animate-spin' : ''}`} />
            Check All Health
          </button>
          <button
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="flex items-center px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Service
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : services?.length > 0 ? (
        <div className="space-y-4">
          {/* Groupes par domaine */}
          {sortedDomainGroups.map(([domainId, group]) => (
            <ServiceGroup
              key={domainId}
              title={group.domainName}
              icon={<GlobeAltIcon className="h-5 w-5 text-cyan-400" />}
              services={group.services}
              isExpanded={expandedGroups.has(domainId)}
              onToggle={() => toggleGroup(domainId)}
            >
              {group.services.map((service) => (
                <ServiceCard
                  key={service.id}
                  service={service}
                  onEdit={handleEdit}
                  onDelete={(id) => deleteMutation.mutate(id)}
                  onHealthCheck={(id) => healthCheckMutation.mutate(id)}
                  isHealthChecking={healthCheckMutation.isPending}
                  onEditRoute={handleEditRoute}
                />
              ))}
            </ServiceGroup>
          ))}

          {/* Services orphelins (sans domaine) */}
          {groupedServices.orphans.length > 0 && (
            <ServiceGroup
              title="Sans domaine"
              icon={<ServerIcon className="h-5 w-5 text-gray-400" />}
              services={groupedServices.orphans}
              isExpanded={expandedGroups.has('orphans')}
              onToggle={() => toggleGroup('orphans')}
            >
              {groupedServices.orphans.map((service) => (
                <ServiceCard
                  key={service.id}
                  service={service}
                  onEdit={handleEdit}
                  onDelete={(id) => deleteMutation.mutate(id)}
                  onHealthCheck={(id) => healthCheckMutation.mutate(id)}
                  isHealthChecking={healthCheckMutation.isPending}
                  onEditRoute={handleEditRoute}
                />
              ))}
            </ServiceGroup>
          )}
        </div>
      ) : (
        <div className="text-center py-12 bg-gray-800 rounded-xl border border-gray-700">
          <ServerIcon className="h-12 w-12 text-gray-500 mx-auto mb-4" />
          <p className="text-gray-400">No services yet</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 text-primary-400 hover:text-primary-300"
          >
            Add your first service
          </button>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-xl p-6 w-full max-w-xl border border-gray-700 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-semibold text-white mb-4">
              {editingService ? 'Edit Service' : 'New Service'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="My Backend Service"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                  required
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>

              {/* Load Balancer Toggle */}
              <div className="p-4 bg-gray-900/50 rounded-lg border border-gray-700">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.loadBalancer}
                    onChange={(e) => setFormData({ ...formData, loadBalancer: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                  />
                  <div className="flex items-center gap-2">
                    <ScaleIcon className="h-5 w-5 text-purple-400" />
                    <span className="text-white font-medium">Enable Load Balancer</span>
                  </div>
                </label>
                <p className="text-xs text-gray-500 mt-2 ml-7">
                  Distribute traffic across multiple backend servers
                </p>
              </div>

              {/* Single Backend Mode */}
              {!formData.loadBalancer && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Host</label>
                    <input
                      type="text"
                      value={formData.host}
                      onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                      placeholder="192.168.1.100"
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      required={!formData.loadBalancer}
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Port</label>
                    <input
                      type="number"
                      value={formData.port}
                      onChange={(e) => setFormData({ ...formData, port: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                      required={!formData.loadBalancer}
                    />
                  </div>
                </div>
              )}

              {/* Load Balancer Configuration */}
              {formData.loadBalancer && (
                <div className="space-y-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-lg">
                  {/* LB Strategy */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Load Balancing Strategy</label>
                    <select
                      value={formData.lbStrategy}
                      onChange={(e) => setFormData({ ...formData, lbStrategy: e.target.value })}
                      className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-purple-500"
                    >
                      <option value="ROUND_ROBIN">Round Robin</option>
                      <option value="WEIGHTED">Weighted</option>
                      <option value="FAILOVER">Failover</option>
                    </select>
                  </div>

                  {/* Backends List */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">Backend Servers</label>
                    <div className="space-y-2">
                      {formData.backends.map((backend, index) => (
                        <div key={index} className="flex gap-2">
                          <input
                            type="text"
                            value={backend.url}
                            onChange={(e) => {
                              const newBackends = [...formData.backends];
                              newBackends[index].url = e.target.value;
                              setFormData({ ...formData, backends: newBackends });
                            }}
                            placeholder="http://server:8080"
                            className="flex-1 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-purple-500"
                          />
                          {formData.lbStrategy === 'WEIGHTED' && (
                            <input
                              type="number"
                              value={backend.weight}
                              onChange={(e) => {
                                const newBackends = [...formData.backends];
                                newBackends[index].weight = parseInt(e.target.value, 10) || 1;
                                setFormData({ ...formData, backends: newBackends });
                              }}
                              min="1"
                              max="100"
                              className="w-20 px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-purple-500"
                              title="Weight"
                            />
                          )}
                          {formData.backends.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newBackends = formData.backends.filter((_, i) => i !== index);
                                setFormData({ ...formData, backends: newBackends });
                              }}
                              className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg"
                            >
                              <TrashIcon className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFormData({
                          ...formData,
                          backends: [...formData.backends, { url: '', weight: 1 }]
                        });
                      }}
                      className="mt-2 flex items-center gap-1 text-sm text-purple-400 hover:text-purple-300"
                    >
                      <PlusIcon className="h-4 w-4" /> Add Backend
                    </button>
                  </div>

                  {/* Sticky Sessions */}
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lbStickySessions}
                        onChange={(e) => setFormData({ ...formData, lbStickySessions: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-300">Sticky Sessions</span>
                    </label>
                    {formData.lbStickySessions && (
                      <input
                        type="text"
                        value={formData.lbCookieName}
                        onChange={(e) => setFormData({ ...formData, lbCookieName: e.target.value })}
                        placeholder="Cookie name"
                        className="flex-1 px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-white text-sm focus:outline-none focus:border-purple-500"
                      />
                    )}
                  </div>

                  {/* Health Check */}
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lbHealthCheck}
                        onChange={(e) => setFormData({ ...formData, lbHealthCheck: e.target.checked })}
                        className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-300">Health Check</span>
                    </label>
                    {formData.lbHealthCheck && (
                      <div className="flex-1 flex gap-2">
                        <input
                          type="text"
                          value={formData.lbHealthPath}
                          onChange={(e) => setFormData({ ...formData, lbHealthPath: e.target.value })}
                          placeholder="/health"
                          className="flex-1 px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-white text-sm focus:outline-none focus:border-purple-500"
                        />
                        <input
                          type="text"
                          value={formData.lbHealthInterval}
                          onChange={(e) => setFormData({ ...formData, lbHealthInterval: e.target.value })}
                          placeholder="10s"
                          className="w-20 px-3 py-1.5 bg-gray-700 border border-gray-600 rounded text-white text-sm focus:outline-none focus:border-purple-500"
                          title="Interval (e.g., 10s, 30s)"
                        />
                      </div>
                    )}
                  </div>

                  {/* Pass Host Header */}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.lbPassHostHeader}
                      onChange={(e) => setFormData({ ...formData, lbPassHostHeader: e.target.checked })}
                      className="rounded bg-gray-700 border-gray-600 text-purple-500 focus:ring-purple-500"
                    />
                    <span className="text-sm text-gray-300">Pass Host Header</span>
                  </label>
                </div>
              )}

              <div>
                <label className="block text-sm text-gray-400 mb-1">Backend Protocol</label>
                <select
                  value={formData.protocol}
                  onChange={(e) => setFormData({ ...formData, protocol: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="http">HTTP (web service)</option>
                  <option value="https">HTTPS (web service sécurisé)</option>
                  <option value="h2c">H2C (HTTP/2 sans TLS)</option>
                  <option value="tcp">TCP (connexion brute)</option>
                  <option value="udp">UDP (connexion brute)</option>
                </select>
                <p className="text-xs text-gray-500 mt-1">
                  HTTP/HTTPS pour les services web, TCP/UDP pour les autres
                </p>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Health Endpoint</label>
                <input
                  type="text"
                  value={formData.healthEndpoint}
                  onChange={(e) => setFormData({ ...formData, healthEndpoint: e.target.value })}
                  placeholder="/health or /api/status"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Environment</label>
                <select
                  value={formData.environment}
                  onChange={(e) => setFormData({ ...formData, environment: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                >
                  <option value="">Not specified</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                  <option value="testing">Testing</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={formData.tags}
                  onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                  placeholder="api, backend, nodejs"
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500"
                />
              </div>
              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                  className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
                >
                  {editingService ? 'Update' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Route Edit Modal */}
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
                  {editingRoute.domain?.name || 'N/A'}
                </div>
              </div>

              {/* Subdomain */}
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Subdomain
                </label>
                <input
                  type="text"
                  value={routeForm.subdomain}
                  onChange={(e) => setRouteForm({ ...routeForm, subdomain: e.target.value })}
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
                  value={routeForm.pathPrefix}
                  onChange={(e) => setRouteForm({ ...routeForm, pathPrefix: e.target.value })}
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
                  value={routeForm.type}
                  onChange={(e) => setRouteForm({ ...routeForm, type: e.target.value })}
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
                  value={routeForm.serviceUrl}
                  onChange={(e) => setRouteForm({ ...routeForm, serviceUrl: e.target.value })}
                  placeholder="http://service:8080"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-primary-500"
                />
              </div>

              {/* Checkboxes */}
              <div className="grid grid-cols-2 gap-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeForm.enabled}
                    onChange={(e) => setRouteForm({ ...routeForm, enabled: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">Enabled</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeForm.tlsEnabled}
                    onChange={(e) => setRouteForm({ ...routeForm, tlsEnabled: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">TLS</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeForm.websocket}
                    onChange={(e) => setRouteForm({ ...routeForm, websocket: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">WebSocket</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={routeForm.stripPrefix}
                    onChange={(e) => setRouteForm({ ...routeForm, stripPrefix: e.target.checked })}
                    className="rounded bg-gray-700 border-gray-600 text-primary-500 focus:ring-primary-500"
                  />
                  <span className="text-sm text-gray-300">Strip Prefix</span>
                </label>
              </div>

              {/* WAF (Web Application Firewall) */}
              {routeForm.type === 'HTTP' && (
                <div className="border-t border-gray-700 pt-4 mt-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <ShieldExclamationIcon className="h-5 w-5 text-amber-500" />
                      <span className="text-sm font-medium text-gray-300">Web Application Firewall (WAF)</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={routeForm.wafEnabled}
                        onChange={(e) => setRouteForm({ ...routeForm, wafEnabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                    </label>
                  </div>

                  {routeForm.wafEnabled && (
                    <div className="grid grid-cols-2 gap-3 pl-7">
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Mode</label>
                        <select
                          value={routeForm.wafMode}
                          onChange={(e) => setRouteForm({ ...routeForm, wafMode: e.target.value })}
                          className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="BLOCK">Block</option>
                          <option value="DETECT">Detect Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-gray-500 mb-1">Security Level</label>
                        <select
                          value={routeForm.wafLevel}
                          onChange={(e) => setRouteForm({ ...routeForm, wafLevel: e.target.value })}
                          className="w-full px-2 py-1.5 bg-gray-700 border border-gray-600 rounded text-sm text-white focus:outline-none focus:border-amber-500"
                        >
                          <option value="LOW">Low (PL1)</option>
                          <option value="MEDIUM">Medium (PL2)</option>
                          <option value="HIGH">High (PL3)</option>
                          <option value="PARANOID">Paranoid (PL4)</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <p className="text-xs text-gray-500">
                          {routeForm.wafMode === 'BLOCK'
                            ? 'Malicious requests will be blocked.'
                            : 'Threats will be logged but not blocked.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Preview */}
              <div className="p-3 bg-gray-900 rounded-lg">
                <div className="text-xs text-gray-500 mb-1">Preview</div>
                <div className="text-sm text-white font-mono">
                  {routeForm.subdomain === '@'
                    ? editingRoute.domain?.name
                    : `${routeForm.subdomain}.${editingRoute.domain?.name}`}
                  {routeForm.pathPrefix && <span className="text-gray-500">{routeForm.pathPrefix}</span>}
                  <span className="text-gray-600"> → </span>
                  <span className="text-orange-400">{routeForm.serviceUrl || '...'}</span>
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
