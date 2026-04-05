import { useState, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { traefikApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import useContainerMutations from './useContainerMutations';
import { instanceToFormData, INITIAL_FORM_DATA } from './InstanceFormModal';
import type { InstanceFormData } from './InstanceFormModal';
import EntryPointsModal from './EntryPointsModal';
import ConfigPreviewModal from './ConfigPreviewModal';
import type { ConfigPreviewData } from './ConfigPreviewModal';
import WafSection from './WafSection';
import {
  ArrowLeftIcon,
  ServerStackIcon,
  TrashIcon,
  PlayIcon,
  StopIcon,
  CogIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  AdjustmentsHorizontalIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../types/models';
import type { AxiosResponse } from 'axios';

type TabKey = 'config' | 'entrypoints' | 'waf' | 'preview';

export default function InstanceDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('config');
  const [formData, setFormData] = useState<InstanceFormData>(INITIAL_FORM_DATA);
  const [isEditing, setIsEditing] = useState(false);
  const [configPreview, setConfigPreview] = useState<ConfigPreviewData | null>(null);
  const [configLoading, setConfigLoading] = useState(false);

  const { data: instance, isLoading } = useQuery<TraefikInstance>({
    queryKey: ['traefik-instance', id],
    queryFn: () => traefikApi.getInstance(id!).then((res: AxiosResponse) => res.data),
    enabled: !!id,
  });

  const { data: instances } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });

  const noop = () => {};
  const { deployMutation, startMutation, stopMutation, generateConfigMutation, deleteMutation } = useContainerMutations(noop);

  const updateMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => traefikApi.updateInstance(id!, data),
    onSuccess: () => {
      toast.success('Instance updated');
      setIsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
      queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
    },
  });

  const startEditing = () => {
    if (instance) {
      setFormData(instanceToFormData(instance));
      setIsEditing(true);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      ...formData,
      httpPort: parseInt(String(formData.httpPort)),
      httpsPort: parseInt(String(formData.httpsPort)),
      dashboardPort: formData.dashboardPort ? parseInt(String(formData.dashboardPort)) : null,
      parentId: formData.parentId || null,
      dockerNetwork: formData.dockerNetwork || null,
    });
  };

  const loadPreview = async () => {
    setConfigLoading(true);
    try {
      const res = await traefikApi.getConfigPreview(id!);
      setConfigPreview(res.data);
    } catch {
      toast.error('Failed to load config');
    } finally {
      setConfigLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!instance) return;
    if (await confirm({ title: 'Delete instance', message: `Delete "${instance.name}"? This cannot be undone.`, confirmLabel: 'Delete', variant: 'danger' })) {
      deleteMutation.mutate(id!);
      navigate('/containers');
    }
  };

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }

  if (!instance) {
    return (
      <div className="p-8">
        <button onClick={() => navigate('/containers')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> Back to Containers
        </button>
        <div className="text-center py-24 text-gray-400">Instance not found</div>
      </div>
    );
  }

  const masterInstances = instances?.filter(i => i.role === 'MASTER' && i.id !== id) || [];

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/containers')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> Back to Containers
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${instance.status === 'RUNNING' ? 'bg-green-500/20' : 'bg-gray-700'}`}>
            <ServerStackIcon className={`h-7 w-7 ${instance.status === 'RUNNING' ? 'text-green-400' : 'text-gray-400'}`} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">{instance.name}</h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-xs px-2 py-0.5 rounded ${instance.role === 'MASTER' ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'}`}>{instance.role}</span>
              <span className={`text-xs px-2 py-0.5 rounded ${instance.status === 'RUNNING' ? 'bg-green-500/20 text-green-300' : 'bg-gray-500/20 text-gray-300'}`}>{instance.status}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {instance.status === 'RUNNING' ? (
            <button onClick={() => stopMutation.mutate(id!)} className="flex items-center gap-2 px-4 py-2 bg-gray-700 rounded-lg hover:bg-gray-600 text-gray-300 transition-colors">
              <StopIcon className="h-4 w-4" /> Stop
            </button>
          ) : instance.status === 'STOPPED' ? (
            <button onClick={() => startMutation.mutate(id!)} className="flex items-center gap-2 px-4 py-2 bg-green-500/20 text-green-400 rounded-lg hover:bg-green-500/30 transition-colors">
              <PlayIcon className="h-4 w-4" /> Start
            </button>
          ) : null}
          <button onClick={() => deployMutation.mutate(id!)} disabled={deployMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 bg-purple-500/20 text-purple-400 rounded-lg hover:bg-purple-500/30 disabled:opacity-50 transition-colors">
            <CogIcon className={`h-4 w-4 ${deployMutation.isPending ? 'animate-spin' : ''}`} /> Deploy
          </button>
          <button onClick={handleDelete} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 rounded-lg hover:bg-red-500/20 transition-colors">
            <TrashIcon className="h-4 w-4" /> Delete
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-gray-700/50">
        {([
          { key: 'config' as TabKey, icon: AdjustmentsHorizontalIcon, label: 'Configuration' },
          { key: 'entrypoints' as TabKey, icon: ServerStackIcon, label: 'Entry Points' },
          ...(instance.role === 'DISPATCHER' && instance.wafEnabled
            ? [{ key: 'waf' as TabKey, icon: ShieldCheckIcon, label: 'WAF' }]
            : []),
          { key: 'preview' as TabKey, icon: DocumentTextIcon, label: 'Config Preview' },
        ]).map(({ key, icon: Icon, label }) => (
          <button key={key} onClick={() => { setActiveTab(key); if (key === 'preview') loadPreview(); }}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
            }`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-8">
        {activeTab === 'config' && (
          <ConfigSection instance={instance} formData={formData} setFormData={setFormData}
            isEditing={isEditing} onStartEdit={startEditing} onCancel={() => setIsEditing(false)}
            onSubmit={handleSubmit} masterInstances={masterInstances} isPending={updateMutation.isPending} />
        )}
        {activeTab === 'entrypoints' && (
          <EntryPointsModal selectedInstance={instance} onClose={noop} inline />
        )}
        {activeTab === 'waf' && (
          <WafSection instance={instance} onRefresh={() => {
            queryClient.invalidateQueries({ queryKey: ['traefik-instance', id] });
            queryClient.invalidateQueries({ queryKey: ['traefik-instances'] });
          }} />
        )}
        {activeTab === 'preview' && (
          configLoading ? (
            <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>
          ) : configPreview ? (
            <ConfigPreviewModal instance={instance} configPreview={configPreview} configLoading={false} onClose={noop} inline />
          ) : (
            <div className="text-center py-12 text-gray-400">Click tab to load config preview</div>
          )
        )}
      </div>
    </div>
  );
}

/* Inline config section — shows instance details or edit form */
function ConfigSection({ instance, formData, setFormData, isEditing, onStartEdit, onCancel, onSubmit, masterInstances, isPending }: {
  instance: TraefikInstance; formData: InstanceFormData; setFormData: React.Dispatch<React.SetStateAction<InstanceFormData>>;
  isEditing: boolean; onStartEdit: () => void; onCancel: () => void; onSubmit: (e: FormEvent) => void;
  masterInstances: TraefikInstance[]; isPending: boolean;
}) {
  if (!isEditing) {
    return (
      <div className="space-y-5">
        <div className="flex justify-between items-center">
          <h3 className="text-white font-medium">Instance Configuration</h3>
          <button onClick={onStartEdit} className="px-3 py-1.5 text-sm text-primary-400 hover:bg-primary-500/10 rounded-lg">Edit</button>
        </div>
        <div className="grid grid-cols-2 gap-6">
          <InfoField label="Name" value={instance.name} />
          <InfoField label="Role" value={instance.role} />
          <InfoField label="Container" value={instance.containerName} mono />
          <InfoField label="Status" value={instance.status} />
          {instance.role === 'MASTER' && (
            <>
              <InfoField label="HTTP Port" value={String(instance.httpPort)} />
              <InfoField label="HTTPS Port" value={String(instance.httpsPort)} />
            </>
          )}
          <InfoField label="Docker Network" value={instance.dockerNetwork || 'N/A'} />
          <InfoField label="Domains" value={String(instance.domains?.length || 0)} />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <h3 className="text-white font-medium">Edit Configuration</h3>
      <div className="grid grid-cols-2 gap-6">
        <div>
          <label className="block text-sm text-gray-400 mb-1">Name</label>
          <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })}
            className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50" />
        </div>
        <div>
          <label className="block text-sm text-gray-400 mb-1">Role</label>
          <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value as InstanceFormData['role'] })}
            className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50">
            <option value="MASTER">Master</option><option value="DISPATCHER">Dispatcher</option>
          </select>
        </div>
      </div>
      {formData.role === 'DISPATCHER' && masterInstances.length > 0 && (
        <div>
          <label className="block text-sm text-gray-400 mb-1">Parent Instance</label>
          <select value={formData.parentId} onChange={e => setFormData({ ...formData, parentId: e.target.value })}
            className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50">
            <option value="">Standalone</option>
            {masterInstances.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
      )}
      {formData.role === 'MASTER' && (
        <div className="grid grid-cols-3 gap-6">
          <div><label className="block text-sm text-gray-400 mb-1">HTTP Port</label>
            <input type="number" value={formData.httpPort} onChange={e => setFormData({ ...formData, httpPort: e.target.value })}
              className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50" /></div>
          <div><label className="block text-sm text-gray-400 mb-1">HTTPS Port</label>
            <input type="number" value={formData.httpsPort} onChange={e => setFormData({ ...formData, httpsPort: e.target.value })}
              className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50" /></div>
          <div><label className="block text-sm text-gray-400 mb-1">Dashboard Port</label>
            <input type="number" value={formData.dashboardPort} onChange={e => setFormData({ ...formData, dashboardPort: e.target.value })}
              className="w-full px-4 py-2.5 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm focus:outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/50" /></div>
        </div>
      )}
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-gray-400 hover:text-white">Cancel</button>
        <button type="submit" disabled={isPending}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg disabled:opacity-50">
          {isPending ? 'Saving...' : 'Save'}
        </button>
      </div>
    </form>
  );
}

function InfoField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="p-4 bg-gray-900/50 rounded-lg">
      <p className="text-xs text-gray-500 mb-1">{label}</p>
      <p className={`text-white text-base ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  );
}
