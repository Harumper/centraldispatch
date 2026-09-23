import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import GeneralSection from './GeneralSection';
import BackendsSection from './BackendsSection';
import ServiceRoutes from './ServiceRoutes';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  ServerIcon,
  TrashIcon,
  AdjustmentsHorizontalIcon,
  ServerStackIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import type { Service, ServiceStatus } from '../../types/models';
import type { AxiosError, AxiosResponse } from 'axios';

const statusColors: Record<ServiceStatus, string> = {
  ONLINE: 'bg-green-500/20 text-green-300 border-green-500/50',
  OFFLINE: 'bg-red-500/20 text-red-300 border-red-500/50',
  UNKNOWN: 'bg-gray-500/20 text-gray-300 border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

const envColors: Record<string, string> = {
  production: 'bg-red-500/20 text-red-300',
  staging: 'bg-yellow-500/20 text-yellow-300',
  development: 'bg-blue-500/20 text-blue-300',
  testing: 'bg-purple-500/20 text-purple-300',
};

type TabKey = 'general' | 'backends' | 'routes' | 'advanced';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: AdjustmentsHorizontalIcon,
  backends: ServerStackIcon,
  routes: DocumentTextIcon,
  advanced: ExclamationTriangleIcon,
};

import { primaryBackendUrl } from '../../lib/backendDisplay';

function getServiceUrl(svc: Service): string {
  return primaryBackendUrl(svc);
}

export default function ServiceDetail() {
  const { t } = useTranslation(['services', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('general');

  const { data: service, isLoading } = useQuery<Service>({
    queryKey: ['service', id],
    queryFn: () => serviceApi.getService(id!).then((r: AxiosResponse) => r.data),
    enabled: !!id,
  });

  const refreshQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['service', id] });
    queryClient.invalidateQueries({ queryKey: ['services'] });
  };

  const healthMut = useMutation({
    mutationFn: () => serviceApi.checkHealth(id!),
    onSuccess: (data: AxiosResponse<{ status: string }>) => { toast.success(`Status: ${data.data.status}`); refreshQueries(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Health check failed'),
  });

  const deleteMut = useMutation({
    mutationFn: () => serviceApi.deleteService(id!),
    onSuccess: () => { toast.success('Service archived'); refreshQueries(); navigate('/services'); },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to archive service')),
  });

  const handleArchive = async () => {
    if (!service) return;
    if (await confirm({ title: 'Archive service', message: `Archive "${service.name}"? It can be restored within 30 days.`, confirmLabel: 'Archive', variant: 'warning' })) {
      deleteMut.mutate();
    }
  };

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }

  if (!service) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('services:title')}
        </button>
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/services')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('services:title')}
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${service.status === 'ONLINE' ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
            <ServerIcon className={`h-7 w-7 ${service.status === 'ONLINE' ? 'text-green-400' : 'text-content-secondary'}`} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{service.name}</h1>
            {getServiceUrl(service) && (
              <p className="text-sm text-content-secondary font-mono mt-0.5">{getServiceUrl(service)}</p>
            )}
            <div className="flex items-center gap-2 mt-1.5">
              <span className={`text-xs px-2 py-0.5 rounded border ${statusColors[service.status]}`}>{service.status}</span>
              {service.environment && (
                <span className={`text-xs px-2 py-0.5 rounded ${envColors[service.environment] || 'bg-surface-tertiary text-content-secondary'}`}>{service.environment}</span>
              )}
            </div>
          </div>
        </div>
        <button onClick={() => healthMut.mutate()} disabled={healthMut.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary text-content-secondary transition-colors">
          <ArrowPathIcon className={`h-4 w-4 ${healthMut.isPending ? 'animate-spin' : ''}`} /> {t('services:healthCheck')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-border/50">
        {(['general', 'backends', 'routes', 'advanced'] as TabKey[]).map((key) => {
          const Icon = TAB_ICONS[key];
          return (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activeTab === key ? 'bg-primary-600 text-white' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
              }`}>
              <Icon className="h-4 w-4" />
              {t(`services:tabs.${key}`)}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'general' && <GeneralSection service={service} onRefresh={refreshQueries} />}
        {activeTab === 'backends' && <BackendsSection service={service} onRefresh={refreshQueries} />}
        {activeTab === 'routes' && <ServiceRoutes service={service} onRefresh={refreshQueries} />}
        {activeTab === 'advanced' && (
          <div>
            <div className="flex items-center gap-2 mb-4">
              <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
              <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
            </div>
            <div className="border border-red-500/20 rounded-lg p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-content-secondary">{t('services:advanced.archiveService')}</p>
                  <p className="text-xs text-content-muted mt-0.5">{t('services:advanced.restoreWithin30Days')}</p>
                </div>
                <button onClick={handleArchive}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors">
                  <TrashIcon className="h-4 w-4" /> {t('services:archive')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
