import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import ServiceInfoSection from '../../components/serviceDrawer/ServiceInfoSection';
import BackendsSection from '../../components/serviceDrawer/BackendsSection';
import RoutesSection from '../../components/serviceDrawer/RoutesSection';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  ServerIcon,
  ScaleIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceStatus } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
  OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
  UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

export default function ServiceDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  const { data: service, isLoading } = useQuery<Service>({
    queryKey: ['service', id],
    queryFn: () => serviceApi.getService(id!).then((res: AxiosResponse) => res.data),
    enabled: !!id,
  });

  const healthCheckMutation = useMutation({
    mutationFn: () => serviceApi.checkHealth(id!),
    onSuccess: (data: AxiosResponse<{ status: string }>) => {
      toast.success(`Status: ${data.data.status}`);
      queryClient.invalidateQueries({ queryKey: ['service', id] });
      queryClient.invalidateQueries({ queryKey: ['services'] });
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Health check failed');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => serviceApi.deleteService(id!),
    onSuccess: () => {
      toast.success('Service archived');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      navigate('/services');
    },
  });

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['service', id] });
    queryClient.invalidateQueries({ queryKey: ['services'] });
  };

  const handleDelete = async () => {
    if (!service) return;
    if (await confirm({
      title: 'Archive service',
      message: `Archive "${service.name}"? It can be restored within 30 days.`,
      confirmLabel: 'Archive',
      variant: 'warning',
    })) {
      deleteMutation.mutate();
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 flex justify-center py-24">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="p-8">
        <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> Back to Services
        </button>
        <div className="text-center py-24 text-gray-400">Service not found</div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Header */}
      <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> Back to Services
      </button>

      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-gray-700'}`}>
            <ServerIcon className={`h-7 w-7 ${service.status === 'ONLINE' ? 'text-green-400' : 'text-gray-400'}`} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">{service.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-xs px-2 py-0.5 rounded border ${statusColors[service.status]}`}>
                {service.status}
              </span>
              {service.loadBalancer && (
                <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/50">
                  <ScaleIcon className="h-3 w-3 inline mr-1" />Load Balancer
                </span>
              )}
              {service.environment && (
                <span className="text-xs px-2 py-0.5 bg-gray-700 rounded text-gray-300">{service.environment}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => healthCheckMutation.mutate()}
            disabled={healthCheckMutation.isPending}
            className="flex items-center gap-2 px-3 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-gray-300 transition-colors"
          >
            <ArrowPathIcon className={`h-4 w-4 ${healthCheckMutation.isPending ? 'animate-spin' : ''}`} />
            Health Check
          </button>
          <button
            onClick={handleDelete}
            className="flex items-center gap-2 px-3 py-2 bg-red-500/10 text-red-400 rounded-lg hover:bg-red-500/20 transition-colors"
          >
            <TrashIcon className="h-4 w-4" />
            Archive
          </button>
        </div>
      </div>

      {/* Sections */}
      <div className="space-y-6">
        <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
          <ServiceInfoSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={handleRefresh}
          />
        </div>

        <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
          <BackendsSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={handleRefresh}
          />
        </div>

        <div className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden">
          <RoutesSection
            service={service}
            isOpen={true}
            onToggle={() => {}}
            onRefresh={handleRefresh}
          />
        </div>
      </div>
    </div>
  );
}
