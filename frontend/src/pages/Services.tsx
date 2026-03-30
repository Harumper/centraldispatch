import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi, domainApi } from '../services/api';
import ServiceWizard from '../components/ServiceWizard';
import ServiceDrawer from '../components/ServiceDrawer';
import ServiceGroup from './services/ServiceGroup';
import ServiceCard from './services/ServiceCard';
import ArchivedSection from './services/ArchivedSection';
import {
  PlusIcon,
  ArrowPathIcon,
  ServerIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import type { Service, Domain } from '../types/models';
import type { AxiosResponse, AxiosError } from 'axios';

interface DomainGroup {
  domain: Domain | undefined;
  domainName: string;
  services: Service[];
}

interface GroupedServices {
  byDomain: Record<string, DomainGroup>;
  orphans: Service[];
}

export default function Services() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  // Wizard and drawer state
  const [showWizard, setShowWizard] = useState<boolean>(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [showDrawer, setShowDrawer] = useState<boolean>(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // Fetch services with routes included
  const { data: services, isLoading } = useQuery<Service[]>({
    queryKey: ['services'],
    queryFn: () => serviceApi.getServices({ includeRoutes: true }).then((res: AxiosResponse) => res.data),
  });

  // Fetch domains for grouping
  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((res: AxiosResponse) => res.data),
  });

  // Check URL params for auto-open wizard
  useEffect(() => {
    if (searchParams.get('add') === 'true') {
      setShowWizard(true);
    }
  }, [searchParams]);

  // Auto-open service drawer when navigated from domain routes
  useEffect(() => {
    const openServiceId = (location.state as { openServiceId?: string } | null)?.openServiceId;
    if (openServiceId && services) {
      const service = services.find(s => s.id === openServiceId);
      if (service) {
        setSelectedService(service);
        setShowDrawer(true);
        window.history.replaceState({}, '');
      }
    }
  }, [location.state, services]);

  // Group services by domain
  const groupedServices = useMemo<GroupedServices>(() => {
    if (!services) return { byDomain: {}, orphans: [] };

    const byDomain: Record<string, DomainGroup> = {};
    const orphans: Service[] = [];

    services.forEach(service => {
      const serviceRoutes = service.routes || [];

      if (serviceRoutes.length === 0) {
        orphans.push(service);
      } else {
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
          // Avoid duplicates
          if (!byDomain[domainId].services.find(s => s.id === service.id)) {
            byDomain[domainId].services.push(service);
          }
        });
      }
    });

    return { byDomain, orphans };
  }, [services, domains]);

  // Sort domain groups by name
  const sortedDomainGroups = useMemo<[string, DomainGroup][]>(() => {
    return Object.entries(groupedServices.byDomain)
      .sort(([, a], [, b]) => a.domainName.localeCompare(b.domainName));
  }, [groupedServices.byDomain]);

  const toggleGroup = (groupId: string) => {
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

  const deleteMutation = useMutation({
    mutationFn: (id: string) => serviceApi.deleteService(id),
    onSuccess: () => {
      toast.success('Service archived');
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to archive');
    },
  });

  const healthCheckMutation = useMutation({
    mutationFn: (id: string) => serviceApi.checkHealth(id),
    onSuccess: (data: AxiosResponse<{ status: string }>) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const checkAllHealthMutation = useMutation({
    mutationFn: () => serviceApi.checkAllHealth(),
    onSuccess: (data: AxiosResponse<{ status: string }[]>) => {
      const online = data.data.filter((s) => s.status === 'ONLINE').length;
      toast.success(`Health check complete: ${online}/${data.data.length} online`);
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const handleViewService = (service: Service) => {
    setSelectedService(service);
    setShowDrawer(true);
  };

  const handleCloseWizard = () => {
    setShowWizard(false);
    setEditingService(null);
  };

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['services'] });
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
      ) : services && services.length > 0 ? (
        <div className="space-y-4">
          {/* Domain groups */}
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
                  onDelete={(id: string) => deleteMutation.mutate(id)}
                  onHealthCheck={(id: string) => healthCheckMutation.mutate(id)}
                  isHealthChecking={healthCheckMutation.isPending}
                />
              ))}
            </ServiceGroup>
          ))}

          {/* Orphan services (no domain) */}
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
                  onDelete={(id: string) => deleteMutation.mutate(id)}
                  onHealthCheck={(id: string) => healthCheckMutation.mutate(id)}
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

      {/* Archived Services */}
      <ArchivedSection
        isExpanded={expandedGroups.has('archived')}
        onToggle={() => toggleGroup('archived')}
      />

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
