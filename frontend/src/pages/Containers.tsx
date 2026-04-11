import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { useConfirm } from '../components/ConfirmModal';
import { traefikApi, containerUpdatesApi } from '../services/api';
import type { TraefikInstance } from '../types/models';
import LogsModal from '../components/LogsModal';
import UpdateProgressModal from '../components/updateProgressModal';
import TraefikTab from './containers/TraefikTab';
import PendingUpdatesSection from './containers/PendingUpdatesSection';
import Gate from '../components/Gate';
import ConfigPreviewModal, { type ConfigPreviewData } from './containers/ConfigPreviewModal';
import useContainerMutations from './containers/useContainerMutations';
import { PlusIcon } from '@heroicons/react/24/outline';

type ActionKey = 'logs' | 'config' | 'deploy' | 'update' | 'delete';

export default function Containers() {
  const { t } = useTranslation(['containers', 'common']);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [logsInstance, setLogsInstance] = useState<TraefikInstance | null>(null);
  const [showConfigPreview, setShowConfigPreview] = useState(false);
  const [configPreview, setConfigPreview] = useState<ConfigPreviewData | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState<TraefikInstance | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [updateJobInfo, setUpdateJobInfo] = useState<{ instanceId: string; instanceName: string; jobId: string } | null>(null);

  const confirm = useConfirm();
  const navigate = useNavigate();

  // Queries
  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  // Mutations
  const { deleteMutation, deployMutation } = useContainerMutations(() => {});

  const loadConfigPreview = async (instance: TraefikInstance) => {
    setSelectedInstance(instance);
    setConfigLoading(true);
    setShowConfigPreview(true);
    try {
      const res = await traefikApi.getConfigPreview(instance.id);
      setConfigPreview(res.data);
    } catch {
      toast.error('Failed to load config');
      setConfigPreview(null);
    } finally {
      setConfigLoading(false);
    }
  };

  const startUpdate = async (instanceId: string, instanceName: string) => {
    try {
      const res = await containerUpdatesApi.updateInstance(instanceId);
      const { jobId } = res.data as { jobId: string; message: string };
      setUpdateJobInfo({ instanceId, instanceName, jobId });
      setShowUpdateModal(true);
    } catch (error: { response?: { data?: { error?: string } } } | unknown) {
      const msg = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Failed to start update');
    }
  };

  const handleAction = async (instance: TraefikInstance, action: ActionKey) => {
    switch (action) {
      case 'logs': setLogsInstance(instance); setShowLogsModal(true); break;
      case 'config': loadConfigPreview(instance); break;
      case 'deploy': deployMutation.mutate(instance.id); break;
      case 'update':
        if (await confirm({ title: 'Update instance', message: `Update "${instance.name}" to latest Traefik version?\n\nThis will pull the latest image, stop, remove, and recreate the container.`, confirmLabel: 'Update', variant: 'warning' }))
          startUpdate(instance.id, instance.name);
        break;
      case 'delete':
        if (await confirm({ title: 'Delete instance', message: `Delete "${instance.name}"? This cannot be undone.`, confirmLabel: 'Delete', variant: 'danger' }))
          deleteMutation.mutate(instance.id);
        break;
    }
  };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('containers:title')}</h1>
          <p className="text-content-secondary mt-1">{t('containers:subtitle')}</p>
        </div>
        <Gate permission="traefik:write">
          <button
            onClick={() => navigate('/containers/new')}
            className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white font-medium"
          >
            <PlusIcon className="h-5 w-5" />{t('containers:newInstance')}
          </button>
        </Gate>
      </div>

      {/* Instance List */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : (
        <TraefikTab instances={instances || []} onAction={handleAction} />
      )}

      {/* Pending Updates */}
      <div className="mt-6">
        <PendingUpdatesSection onStartUpdate={startUpdate} />
      </div>

      {/* Modals (non-creation: config preview, logs, update progress) */}
      {showConfigPreview && selectedInstance && (
        <ConfigPreviewModal instance={selectedInstance} configPreview={configPreview}
          configLoading={configLoading} onClose={() => { setShowConfigPreview(false); setSelectedInstance(null); setConfigPreview(null); }} />
      )}
      {showLogsModal && logsInstance && (
        <LogsModal instance={logsInstance} onClose={() => { setShowLogsModal(false); setLogsInstance(null); }} />
      )}
      {showUpdateModal && updateJobInfo && (
        <UpdateProgressModal instanceId={updateJobInfo.instanceId} instanceName={updateJobInfo.instanceName}
          jobId={updateJobInfo.jobId} onClose={() => { setShowUpdateModal(false); setUpdateJobInfo(null); }} />
      )}
    </div>
  );
}
