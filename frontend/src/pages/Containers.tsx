import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi, containerUpdatesApi } from '../services/api';
import type { TraefikInstance } from '../types/models';
import LogsModal from '../components/LogsModal';
import WafTab from './containers/WafTab';
import UpdatesTab from './containers/UpdatesTab';
import EntryPointsModal from './containers/EntryPointsModal';
import WafExclusionsModal from './containers/WafExclusionsModal';
import TraefikTab from './containers/TraefikTab';
import InstanceFormModal, {
  INITIAL_FORM_DATA,
  instanceToFormData,
  type InstanceFormData,
} from './containers/InstanceFormModal';
import ConfigPreviewModal, { type ConfigPreviewData } from './containers/ConfigPreviewModal';
import {
  PlusIcon,
  ServerStackIcon,
  ShieldCheckIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';

type TabKey = 'traefik' | 'waf' | 'updates';
type ActionKey = 'logs' | 'config' | 'generate' | 'entrypoints' | 'update' | 'edit' | 'delete';

export default function Containers() {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [editingInstance, setEditingInstance] = useState<TraefikInstance | null>(null);
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
  const [activeTab, setActiveTab] = useState<TabKey>('traefik');
  const [showEntryPointsModal, setShowEntryPointsModal] = useState(false);
  const [selectedInstance, setSelectedInstance] = useState<TraefikInstance | null>(null);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [logsInstance, setLogsInstance] = useState<TraefikInstance | null>(null);
  const [showConfigPreview, setShowConfigPreview] = useState(false);
  const [configPreview, setConfigPreview] = useState<ConfigPreviewData | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [showExclusionsModal, setShowExclusionsModal] = useState(false);
  const [exclusionsInstance, setExclusionsInstance] = useState<TraefikInstance | null>(null);

  // Queries
  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res) => res.data),
  });
  const { data: updateLogs } = useQuery({
    queryKey: ['container-update-logs'],
    queryFn: () => containerUpdatesApi.getLogs({ limit: 50 }).then((r) => r.data),
    refetchInterval: activeTab === 'updates' ? 10000 : false,
  });
  const { data: updateStatus } = useQuery({
    queryKey: ['container-update-status'],
    queryFn: () => containerUpdatesApi.getStatus().then((r) => r.data),
    refetchInterval: activeTab === 'updates' ? 10000 : false,
  });

  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => traefikApi.createInstance(data),
    onSuccess: () => { toast.success('Instance created'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); closeModal(); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to create'),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => traefikApi.updateInstance(id, data),
    onSuccess: () => { toast.success('Instance updated'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); closeModal(); },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deleteInstance(id),
    onSuccess: () => { toast.success('Instance deleted'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to delete'),
  });
  const deployMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deploy(id),
    onSuccess: () => { toast.success('Instance deployed'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to deploy'),
  });
  const startMutation = useMutation({
    mutationFn: (id: string) => traefikApi.start(id),
    onSuccess: () => { toast.success('Instance started'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to start'),
  });
  const stopMutation = useMutation({
    mutationFn: (id: string) => traefikApi.stop(id),
    onSuccess: () => { toast.success('Instance stopped'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to stop'),
  });
  const generateConfigMutation = useMutation({
    mutationFn: (id: string) => traefikApi.generateConfig(id),
    onSuccess: () => toast.success('Config generated'),
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to generate config'),
  });

  const updateContainerMutation = useMutation({
    mutationFn: (id: string) => traefikApi.update(id),
    onSuccess: (data: any) => { toast.success(data.data?.message || 'Updated to latest version'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to update'),
  });

  const deployWafMutation = useMutation({
    mutationFn: (id: string) => traefikApi.deployWaf(id),
    onSuccess: () => { toast.success('WAF deployed'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to deploy WAF'),
  });

  const undeployWafMutation = useMutation({
    mutationFn: (id: string) => traefikApi.undeployWaf(id),
    onSuccess: () => { toast.success('WAF removed'); queryClient.invalidateQueries({ queryKey: ['traefik-instances'] }); },
    onError: (error: any) => toast.error(error.response?.data?.error || 'Failed to remove WAF'),
  });

  // Helpers
  const closeModal = () => { setShowModal(false); setFormData(INITIAL_FORM_DATA); setEditingInstance(null); };

  const handleEdit = (instance: TraefikInstance) => {
    setEditingInstance(instance);
    setFormData(instanceToFormData(instance));
    setShowModal(true);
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

  const handleAction = (instance: TraefikInstance, action: ActionKey) => {
    switch (action) {
      case 'logs': setLogsInstance(instance); setShowLogsModal(true); break;
      case 'config': loadConfigPreview(instance); break;
      case 'generate': generateConfigMutation.mutate(instance.id); break;
      case 'entrypoints': setSelectedInstance(instance); setShowEntryPointsModal(true); break;
      case 'update':
        if (confirm('Update to latest Traefik version?\n\nThis will:\n1. Pull latest image\n2. Stop container\n3. Remove old container\n4. Create and start new container')) {
          updateContainerMutation.mutate(instance.id);
        }
        break;
      case 'edit': handleEdit(instance); break;
      case 'delete':
        if (confirm('Delete this instance?')) { deleteMutation.mutate(instance.id); }
        break;
    }
  };

  const masterInstances = instances?.filter((i) => i.role === 'MASTER') || [];
  const wafContainers = instances?.filter((i) => i.wafContainerName) || [];
  const isAnyLoading = deployMutation.isPending || startMutation.isPending || stopMutation.isPending ||
    generateConfigMutation.isPending || updateContainerMutation.isPending;

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Containers</h1>
          <p className="text-gray-400 mt-1">Manage Traefik instances and WAF containers</p>
        </div>
        <button
          onClick={() => { setFormData(INITIAL_FORM_DATA); setEditingInstance(null); setShowModal(true); }}
          className="flex items-center gap-2 px-4 py-2.5 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white font-medium"
        >
          <PlusIcon className="h-5 w-5" />
          New Instance
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('traefik')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'traefik' ? 'bg-primary-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ServerStackIcon className="h-5 w-5" />
          Traefik ({instances?.length || 0})
        </button>
        <button
          onClick={() => setActiveTab('waf')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'waf' ? 'bg-amber-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ShieldCheckIcon className="h-5 w-5" />
          WAF ({wafContainers.length})
        </button>
        <button
          onClick={() => setActiveTab('updates')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium transition-colors ${
            activeTab === 'updates' ? 'bg-emerald-600 text-white' : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <ArrowDownTrayIcon className="h-5 w-5" />
          Updates
          {updateStatus?.pendingUpdates > 0 && (
            <span className="px-1.5 py-0.5 text-xs bg-emerald-500/30 rounded-full">
              {updateStatus.pendingUpdates}
            </span>
          )}
        </button>
      </div>

      {/* Tab Content */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" />
        </div>
      ) : activeTab === 'traefik' ? (
        <TraefikTab
          instances={instances || []}
          onShowModal={() => setShowModal(true)}
          onAction={handleAction}
          isAnyLoading={isAnyLoading}
          deployMutation={deployMutation}
          startMutation={startMutation}
          stopMutation={stopMutation}
          deployWafMutation={deployWafMutation}
          undeployWafMutation={undeployWafMutation}
        />
      ) : activeTab === 'waf' ? (
        <WafTab
          wafContainers={wafContainers}
          openExclusionsModal={(inst: TraefikInstance) => { setExclusionsInstance(inst); setShowExclusionsModal(true); }}
          onUndeployWaf={(id: string) => undeployWafMutation.mutate(id)}
          undeployWafPending={undeployWafMutation.isPending}
          onViewDispatchers={() => setActiveTab('traefik')}
        />
      ) : (
        <UpdatesTab updateStatus={updateStatus} updateLogs={updateLogs} />
      )}

      {/* Modals */}
      {showModal && (
        <InstanceFormModal
          formData={formData}
          setFormData={setFormData}
          editingInstance={editingInstance}
          masterInstances={masterInstances}
          onSubmit={handleSubmit}
          onClose={closeModal}
        />
      )}
      {showEntryPointsModal && selectedInstance && (
        <EntryPointsModal
          selectedInstance={selectedInstance}
          onClose={() => { setShowEntryPointsModal(false); setSelectedInstance(null); }}
        />
      )}
      {showConfigPreview && selectedInstance && (
        <ConfigPreviewModal
          instance={selectedInstance}
          configPreview={configPreview}
          configLoading={configLoading}
          onClose={() => { setShowConfigPreview(false); setSelectedInstance(null); setConfigPreview(null); }}
        />
      )}
      {showExclusionsModal && exclusionsInstance && (
        <WafExclusionsModal
          instance={exclusionsInstance}
          onClose={() => { setShowExclusionsModal(false); setExclusionsInstance(null); }}
        />
      )}
      {showLogsModal && logsInstance && (
        <LogsModal
          instance={logsInstance}
          onClose={() => { setShowLogsModal(false); setLogsInstance(null); }}
        />
      )}
    </div>
  );
}
