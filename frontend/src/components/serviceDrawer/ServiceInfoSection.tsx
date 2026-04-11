import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import {
  PencilIcon,
  ServerIcon,
} from '@heroicons/react/24/outline';
import type { Service } from '../../types/models';
import { formatDateTime } from '../../utils/formatDate';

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
  const { t } = useTranslation(['services', 'common']);
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState<boolean>(false);

  const [serviceForm, setServiceForm] = useState<ServiceInfoForm>({
    name: '', description: '', host: '', port: 80,
    protocol: 'http', healthEndpoint: '', environment: '', tags: '',
  });

  useEffect(() => {
    if (service) {
      setServiceForm({
        name: service.name || '', description: service.description || '',
        host: service.host || '', port: service.port || 80,
        protocol: service.protocol || 'http', healthEndpoint: service.healthEndpoint || '',
        environment: service.environment || '', tags: service.tags?.join(', ') || '',
      });
    }
  }, [service]);

  const updateServiceMutation = useMutation({
    mutationFn: ({ id, data }: UpdateServiceVariables) => serviceApi.updateService(id, data),
    onSuccess: () => {
      toast.success(t('services:drawer.serviceUpdated'));
      queryClient.invalidateQueries({ queryKey: ['services'] });
      setIsEditing(false);
      onRefresh?.();
    },
    onError: (error: { response?: { data?: { error?: string } } }) => {
      toast.error(error.response?.data?.error || t('services:drawer.failedUpdate'));
    },
  });

  const handleSaveService = () => {
    const data: Record<string, unknown> = {
      name: serviceForm.name, description: serviceForm.description,
      host: serviceForm.host, port: parseInt(String(serviceForm.port), 10),
      protocol: serviceForm.protocol, healthEndpoint: serviceForm.healthEndpoint,
      environment: serviceForm.environment,
      tags: serviceForm.tags ? serviceForm.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    };
    updateServiceMutation.mutate({ id: service.id, data });
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setServiceForm({
      name: service.name || '', description: service.description || '',
      host: service.host || '', port: service.port || 80,
      protocol: service.protocol || 'http', healthEndpoint: service.healthEndpoint || '',
      environment: service.environment || '', tags: service.tags?.join(', ') || '',
    });
  };

  const getServiceUrl = (): string => {
    const j = service?.backends?.[0];
    if (j) return `${j.protocol}://${j.backend?.host || '?'}:${j.port}`;
    return `${service?.protocol || 'http'}://${service?.host || ''}:${service?.port || 80}`;
  };

  return (
    <div className="border-b border-border">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-2">
          <ServerIcon className="h-4 w-4 text-content-secondary" />
          <span className="text-content-primary font-medium">{t('services:drawer.information')}</span>
        </div>
        {!isEditing && (
          <button onClick={() => setIsEditing(true)}
            className="p-1.5 text-content-secondary hover:text-content-primary hover:bg-surface-tertiary rounded">
            <PencilIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="p-4 pt-0 space-y-4">
          {isEditing ? (
            <>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.name')}</label>
                <input type="text" value={serviceForm.name}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, name: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.description')}</label>
                <input type="text" value={serviceForm.description}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
              </div>
              {!service.loadBalancer && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.hostIp')}</label>
                    <input type="text" value={serviceForm.host}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, host: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
                  </div>
                  <div>
                    <label className="block text-sm text-content-secondary mb-1">{t('services:wizardInfo.port')}</label>
                    <input type="number" value={serviceForm.port}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, port: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.protocol')}</label>
                <select value={serviceForm.protocol}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setServiceForm({ ...serviceForm, protocol: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm">
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="h2c">H2C</option>
                  <option value="tcp">TCP</option>
                  <option value="udp">UDP</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.healthEndpoint')}</label>
                <input type="text" value={serviceForm.healthEndpoint}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, healthEndpoint: e.target.value })}
                  placeholder="/health"
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.environment')}</label>
                <select value={serviceForm.environment}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setServiceForm({ ...serviceForm, environment: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm">
                  <option value="">{t('common:notSpecified')}</option>
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                  <option value="testing">Testing</option>
                </select>
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-1">{t('services:general.tags')}</label>
                <input type="text" value={serviceForm.tags}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setServiceForm({ ...serviceForm, tags: e.target.value })}
                  placeholder="api, backend, nodejs"
                  className="w-full px-3 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={handleCancelEdit} className="px-3 py-1.5 text-content-secondary hover:text-content-primary text-sm">
                  {t('common:cancel')}
                </button>
                <button onClick={handleSaveService} disabled={updateServiceMutation.isPending}
                  className="px-4 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm disabled:opacity-50">
                  {updateServiceMutation.isPending ? t('common:saving') : t('common:save')}
                </button>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {service.description && (
                <p className="text-content-secondary text-sm">{service.description}</p>
              )}
              <div className="p-3 bg-surface-tertiary rounded-lg">
                <p className="text-xs text-content-muted mb-1">{t('services:drawer.backendUrl')}</p>
                <p className="text-content-primary font-mono text-sm">{getServiceUrl()}</p>
              </div>
              {service.environment && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-content-muted">{t('services:general.environment')}:</span>
                  <span className="text-xs px-2 py-0.5 bg-surface-tertiary rounded text-content-secondary">
                    {service.environment}
                  </span>
                </div>
              )}
              {service.tags?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {service.tags.map((tag, idx) => (
                    <span key={idx} className="text-xs px-2 py-0.5 bg-surface-tertiary rounded text-content-secondary">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {service.lastCheckedAt && (
                <p className="text-xs text-content-muted">
                  {t('services:drawer.lastHealthCheck')}: {formatDateTime(service.lastCheckedAt)}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
