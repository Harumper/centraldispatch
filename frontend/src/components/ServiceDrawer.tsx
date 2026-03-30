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

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
  OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
  UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

export default function ServiceDrawer({ service, isOpen, onClose, onRefresh }: ServiceDrawerProps) {
  const queryClient = useQueryClient();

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

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-gray-800 rounded-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col shadow-2xl border border-gray-700">
        {/* Header */}
        <div className="p-5 border-b border-gray-700 flex items-center justify-between flex-shrink-0">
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

        {/* Content — all sections visible */}
        <div className="flex-1 overflow-y-auto">
          <ServiceInfoSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={onRefresh}
          />

          <BackendsSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={onRefresh}
          />

          <RoutesSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={onRefresh}
          />
        </div>
      </div>
    </div>
  );
}
