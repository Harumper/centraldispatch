import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import {
  PencilIcon,
  ServerIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';

interface ServiceInfoForm {
  name: string;
  description: string;
  host: string;
  port: number | string;
  protocol: string;
  healthEndpoint: string;
  environment: string;
  tags: string;
}

interface ServiceInfoSectionProps {
  service: Service;
  isOpen: boolean;
  onToggle: () => void;
  onRefresh?: () => void;
}

interface UpdateServiceVariables {
  id: string;
  data: Record<string, unknown>;
}

export default function ServiceInfoSection({ service, isOpen, onToggle, onRefresh }: ServiceInfoSectionProps) {
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState<boolean>(false);

  const [serviceForm, setServiceForm] = useState<ServiceInfoForm>({
    name: '',
    description: '',
    host: '',
    port: 80,
    protocol: 'http',
    healthEndpoint: '',
    environment: '',
    tags: '',
  });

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

  const updateServiceMutation = useMutation({
    mutationFn: ({ id, data }: UpdateServiceVariables) => serviceApi.updateService(id, data),
    onSuccess: () => {
      toast.success('Service updated');
      queryClient.invalidateQueries({ queryKey: ['services'] });
      setIsEditing(false);
      onRefresh?.();
    },
    onError: (error: { response?: { data?: { error?: string } } }) => {
      toast.error(error.response?.data?.error || 'Failed to update service');
    },
  });

  const handleSaveService = () => {
    const data: Record<string, unknown> = {
      name: serviceForm.name,
      description: serviceForm.description,
      host: serviceForm.host,
      port: parseInt(String(serviceForm.port), 10),
      protocol: serviceForm.protocol,
      healthEndpoint: serviceForm.healthEndpoint,
      environment: serviceForm.environment,
      tags: serviceForm.tags
        ? serviceForm.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [],
    };
    updateServiceMutation.mutate({ id: service.id, data });
  };

  const handleCancelEdit = () => {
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
  };

  const getServiceUrl = (): string => {
    if (service?.loadBalancer && service?.backends?.length && service.backends.length > 0) {
      return service.backends[0].url;
    }
    return `${service?.protocol || 'http'}://${service?.host || ''}:${service?.port || 80}`;
  };

  return (
    <div className="border-b border-gray-700">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 hover:bg-gray-750"
      >
        <div className="flex items-center gap-2">
          {isOpen ? (
            <ChevronDownIcon className="h-4 w-4 text-gray-400" />
          ) : (
            <ChevronRightIcon className="h-4 w-4 text-gray-400" />
          )}
          <ServerIcon className="h-4 w-4 text-gray-400" />
          <span className="text-white font-medium">Informations</span>
        </div>
        {!isEditing && (
          <button
            onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
              e.stopPropagation();
              setIsEditing(true);
              if (!isOpen) onToggle();
            }}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          >
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </button>

      {isOpen && (
        <div className="p-4 pt-0 space-y-4">
          {isEditing ? (
            <>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Nom</label>
                <input
                  type="text"
                  value={serviceForm.name}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={serviceForm.description}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, description: e.target.value })}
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
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, host: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm text-gray-400 mb-1">Port</label>
                    <input
                      type="number"
                      value={serviceForm.port}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, port: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm text-gray-400 mb-1">Protocol</label>
                <select
                  value={serviceForm.protocol}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setServiceForm({ ...serviceForm, protocol: e.target.value })}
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
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, healthEndpoint: e.target.value })}
                  placeholder="/health"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Environnement</label>
                <select
                  value={serviceForm.environment}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setServiceForm({ ...serviceForm, environment: e.target.value })}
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
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, tags: e.target.value })}
                  placeholder="api, backend, nodejs"
                  className="w-full px-3 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={handleCancelEdit}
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
  );
}
