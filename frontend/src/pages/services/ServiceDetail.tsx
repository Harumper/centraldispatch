// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { serviceApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import GeneralSection from './GeneralSection';
import BackendsSection from './BackendsSection';
import ServiceRoutes from './ServiceRoutes';
import DetailLayout from '../../components/DetailLayout';
import { useFeatures } from '../../hooks/useFeatures';
import { eeLazy } from '../../eeModules';

// « served by agent X » (lot 6, Pro module, read-only; only when the server reports the feature).
const ServiceAgents = eeLazy<{ serviceId: string }>('agent', 'ServiceAgents');
import {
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
  ONLINE: 'badge-success border-green-500/50',
  OFFLINE: 'badge-danger border-red-500/50',
  UNKNOWN: 'badge-neutral border-gray-500/50',
  MAINTENANCE: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/50',
};

const envColors: Record<string, string> = {
  production: 'badge-danger',
  staging: 'bg-yellow-500/20 text-yellow-300',
  development: 'bg-blue-500/20 text-blue-300',
  testing: 'bg-purple-500/20 text-purple-300',
};

type TabKey = 'general' | 'backends' | 'routes' | 'advanced';
const TAB_KEYS: TabKey[] = ['general', 'backends', 'routes', 'advanced'];

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: AdjustmentsHorizontalIcon,
  backends: ServerStackIcon,
  routes: DocumentTextIcon,
  advanced: ExclamationTriangleIcon,
};

import { primaryBackendUrl } from '../../lib/backendDisplay';
import { deletionMessage } from '../../lib/deletionImpact';

function getServiceUrl(svc: Service): string {
  return primaryBackendUrl(svc);
}

export default function ServiceDetail() {
  const { t } = useTranslation(['services', 'common']);
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [searchParams] = useSearchParams();
  // `?tab=backends` deep-links from the canvas (Lot 3) to the tab that shows the problem.
  const requestedTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<TabKey>(TAB_KEYS.includes(requestedTab as TabKey) ? requestedTab as TabKey : 'general');
  useEffect(() => { if (TAB_KEYS.includes(requestedTab as TabKey)) setActiveTab(requestedTab as TabKey); }, [requestedTab]); // brique 5: in-page links (?tab=general)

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
    onSuccess: (data: AxiosResponse<{ status: string }>) => { toast.success(t('services:toasts.healthStatus', { status: data.data.status })); refreshQueries(); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('services:toasts.healthCheckFailed')),
  });

  const deleteMut = useMutation({
    mutationFn: () => serviceApi.deleteService(id!),
    onSuccess: () => { toast.success(t('services:toasts.archived')); refreshQueries(); navigate('/services'); },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('services:toasts.archiveFailed'))),
  });

  const handleArchive = async () => {
    if (!service) return;
    const message = deletionMessage({
      intro: t('services:archiveModal.intro', { name: service.name }),
      impacts: [{ count: service.routes?.length ?? 0, singular: t('services:archiveSection.routeSingular'), plural: t('services:archiveSection.routePlural'), effect: t('services:archiveModal.routeEffect') }],
      footer: t('services:archiveModal.footer'),
    });
    if (await confirm({ title: t('services:archiveModal.title'), message, confirmLabel: t('services:archive'), variant: 'warning' })) {
      deleteMut.mutate();
    }
  };

  const { agent: agentFeature } = useFeatures();
  const back = { label: t('common:back'), onClick: () => navigate('/services') };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!service) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const online = service.status === 'ONLINE';
  const url = getServiceUrl(service);

  return (
    <DetailLayout
      back={back}
      icon={
        <div className={`p-3 rounded-xl ${online ? 'bg-success-bg' : 'bg-surface-tertiary'}`}>
          <ServerIcon className={`h-7 w-7 ${online ? 'text-green-400' : 'text-content-secondary'}`} />
        </div>
      }
      title={service.name}
      subtitle={url && <span className="font-mono">{url}</span>}
      badges={<>
        <span className={`text-xs px-2 py-0.5 rounded border ${statusColors[service.status]}`}>{service.status}</span>
        {service.environment && (
          <span className={`text-xs px-2 py-0.5 rounded ${envColors[service.environment] || 'bg-surface-tertiary text-content-secondary'}`}>{service.environment}</span>
        )}
      </>}
      actions={
        <button onClick={() => healthMut.mutate()} disabled={healthMut.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary text-content-secondary transition-colors">
          <ArrowPathIcon className={`h-4 w-4 ${healthMut.isPending ? 'animate-spin' : ''}`} /> {t('services:healthCheck')}
        </button>
      }
      tabs={{
        items: (['general', 'backends', 'routes', 'advanced'] as TabKey[]).map((key) => ({ key, label: t(`services:tabs.${key}`), icon: TAB_ICONS[key] })),
        active: activeTab,
        onChange: (key) => setActiveTab(key as TabKey),
      }}
    >
      {activeTab === 'general' && agentFeature && <Suspense fallback={null}><ServiceAgents serviceId={service.id} /></Suspense>}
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
    </DetailLayout>
  );
}
