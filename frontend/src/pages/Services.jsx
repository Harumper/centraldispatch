import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi, domainApi } from '../services/api';
import ServiceWizard from '../components/ServiceWizard';
import ServiceDrawer from '../components/ServiceDrawer';
import {
  PlusIcon,
  TrashIcon,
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
  ScaleIcon,
  ShieldExclamationIcon,
  EyeIcon,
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
function ServiceCard({ service, onView, onDelete, onHealthCheck, isHealthChecking }) {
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
                  {service.routes.slice(0, 3).map((route) => {
                    const fullDomain = route.subdomain === '@'
                      ? route.domain?.name
                      : `${route.subdomain}.${route.domain?.name}`;
                    return (
                      <div key={route.id} className="flex items-center gap-2">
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
                    );
                  })}
                  {service.routes.length > 3 && (
                    <p className="text-xs text-gray-500">+{service.routes.length - 3} more routes</p>
                  )}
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
            onClick={() => onView(service)}
            className="p-2 text-primary-400 hover:bg-primary-500/20 rounded-lg transition-colors"
            title="View / Edit"
          >
            <EyeIcon className="h-4 w-4" />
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
  const [searchParams] = useSearchParams();

  // Wizard and drawer state
  const [showWizard, setShowWizard] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [selectedService, setSelectedService] = useState(null);
  const [showDrawer, setShowDrawer] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  // Check URL params for auto-open wizard
  useEffect(() => {
    if (searchParams.get('add') === 'true') {
      setShowWizard(true);
    }
  }, [searchParams]);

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

  // Service creation/update is now handled by ServiceWizard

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

  // Route editing is now handled by ServiceDrawer

  // View service in drawer
  const handleViewService = (service) => {
    setSelectedService(service);
    setShowDrawer(true);
  };

  // Open wizard for editing
  const handleEditService = (service) => {
    setEditingService(service);
    setShowWizard(true);
  };

  // Close wizard
  const handleCloseWizard = () => {
    setShowWizard(false);
    setEditingService(null);
  };

  // Refresh services
  const handleRefresh = () => {
    queryClient.invalidateQueries(['services']);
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
              setEditingService(null);
              setShowWizard(true);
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
                  onView={handleViewService}
                  onDelete={(id) => deleteMutation.mutate(id)}
                  onHealthCheck={(id) => healthCheckMutation.mutate(id)}
                  isHealthChecking={healthCheckMutation.isPending}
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
                  onView={handleViewService}
                  onDelete={(id) => deleteMutation.mutate(id)}
                  onHealthCheck={(id) => healthCheckMutation.mutate(id)}
                  isHealthChecking={healthCheckMutation.isPending}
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
            onClick={() => setShowWizard(true)}
            className="mt-4 text-primary-400 hover:text-primary-300"
          >
            Add your first service
          </button>
        </div>
      )}

      {/* Service Wizard Modal */}
      <ServiceWizard
        isOpen={showWizard}
        onClose={handleCloseWizard}
        editingService={editingService}
      />

      {/* Service Drawer */}
      <ServiceDrawer
        service={selectedService}
        isOpen={showDrawer}
        onClose={() => {
          setShowDrawer(false);
          setSelectedService(null);
        }}
        onRefresh={handleRefresh}
      />
    </div>
  );
}
