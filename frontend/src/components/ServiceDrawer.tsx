import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../services/api';
import {
  XMarkIcon,
  ArrowPathIcon,
  ServerIcon,
  ScaleIcon,
} from '@heroicons/react/24/outline';
import ServiceInfoSection from './serviceDrawer/ServiceInfoSection';
import BackendsSection from './serviceDrawer/BackendsSection';
import RoutesSection from './serviceDrawer/RoutesSection';
import type { Service, ServiceStatus } from '../types/models';
import type { AxiosError } from 'axios';

interface ServiceDrawerProps {
  service: Service | null;
  isOpen: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

type SectionName = 'info' | 'backends' | 'routes' | '';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
  OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
  UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

export default function ServiceDrawer({ service, isOpen, onClose, onRefresh }: ServiceDrawerProps) {
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState<SectionName>('info');

  const healthCheckMutation = useMutation({
    mutationFn: (id: string) => serviceApi.checkHealth(id),
    onSuccess: (data) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries({ queryKey: ['services'] });
      onRefresh?.();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  if (!isOpen || !service) return null;

  const toggleSection = (section: SectionName) => {
    setActiveSection(activeSection === section ? '' : section);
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
          <ServiceInfoSection
            service={service}
            isOpen={activeSection === 'info'}
            onToggle={() => toggleSection('info')}
            onRefresh={onRefresh}
          />

          <BackendsSection
            service={service}
            isOpen={activeSection === 'backends'}
            onToggle={() => toggleSection('backends')}
            onRefresh={onRefresh}
          />

          <RoutesSection
            service={service}
            isOpen={activeSection === 'routes'}
            onToggle={() => toggleSection('routes')}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </>
  );
}
