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
import InstanceFormModal, {
  INITIAL_FORM_DATA,
  type InstanceFormData,
} from './containers/InstanceFormModal';
import ConfigPreviewModal, { type ConfigPreviewData } from './containers/ConfigPreviewModal';
import useContainerMutations from './containers/useContainerMutations';
import { PlusIcon } from '@heroicons/react/24/outline';

type ActionKey = 'logs' | 'config' | 'deploy' | 'update' | 'delete';

export default function Containers() {
  const { t } = useTranslation(['containers', 'common']);
  const [showModal, setShowModal] = useState(false);
  const [editingInstance, setEditingInstance] = useState<TraefikInstance | null>(null);
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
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
  const closeModal = () => { setShowModal(false); setFormData(INITIAL_FORM_DATA); setEditingInstance(null); };

  // Queries
  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });

  // Mutations (extracted to hook)
  const {
    createMutation, updateMutation, deleteMutation,
    deployMutation, generateConfigMutation,
  } = useContainerMutations(closeModal);

  // Helpers
  const handleEdit = (instance: TraefikInstance) => {
    navigate(`/containers/${instance.id}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = {
      ...formData,
      httpPort: parseInt(String(formData.httpPort)),
      httpsPort: parseInt(String(formData.httpsPort)),
      dashboardPort: formData.dashboardPort ? parseInt(String(formData.dashboardPort)) : null,
      parentId: formData.parentId || null,
      dockerNetwork: formData.dockerNetwork || null,
    };
    if (editingInstance) {
      updateMutation.mutate({ id: editingInstance.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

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
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to start update');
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

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('containers:title')}</h1>
          <p className="text-content-secondary mt-1">{t('containers:subtitle')}</p>
        </div>
        <button
          onClick={() => { setFormData(INITIAL_FORM_DATA); setEditingInstance(null); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white font-medium"
        >
          <PlusIcon className="h-5 w-5" />{t('containers:newInstance')}
        </button>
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

      {/* Modals */}
      {showModal && (
        <InstanceFormModal formData={formData} setFormData={setFormData} editingInstance={editingInstance}
          masterInstances={masterInstances} onSubmit={handleSubmit} onClose={closeModal} />
      )}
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
