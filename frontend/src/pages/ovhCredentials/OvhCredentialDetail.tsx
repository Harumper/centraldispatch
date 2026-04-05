import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ovhApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import OvhGeneralTab from './OvhGeneralTab';
import type { CredentialDetail } from './OvhGeneralTab';
import {
  ArrowLeftIcon,
  CloudIcon,
  CheckCircleIcon,
  XCircleIcon,
  AdjustmentsHorizontalIcon,
  GlobeAltIcon,
  ExclamationTriangleIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';

type TabKey = 'general' | 'domains' | 'advanced';

const TAB_CONFIG: Array<{ key: TabKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'general', label: 'General', Icon: AdjustmentsHorizontalIcon },
  { key: 'domains', label: 'Domains', Icon: GlobeAltIcon },
  { key: 'advanced', label: 'Advanced', Icon: ExclamationTriangleIcon },
];

export default function OvhCredentialDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState<TabKey>('general');
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEndpoint, setEditEndpoint] = useState('ovh-eu');
  const [showSecrets, setShowSecrets] = useState(false);
  const [secrets, setSecrets] = useState({ appKey: '', appSecret: '', consumerKey: '' });

  const { data: credential, isLoading } = useQuery<CredentialDetail>({
    queryKey: ['ovh-credential', id],
    queryFn: () => ovhApi.getCredential(id!).then((r: AxiosResponse) => r.data),
    enabled: !!id,
  });

  const refreshQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['ovh-credential', id] });
    queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
  };

  const updateMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => ovhApi.updateCredential(id!, data),
    onSuccess: () => { toast.success('Credential updated'); refreshQueries(); setIsEditing(false); },
    onError: (e) => toast.error(e.response?.data?.error || 'Failed to update'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => ovhApi.deleteCredential(id!),
    onSuccess: () => { toast.success('Credential deleted'); refreshQueries(); navigate('/ovh'); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Failed to delete'),
  });

  const startEditing = () => {
    if (!credential) return;
    setEditName(credential.name);
    setEditEndpoint(credential.endpoint);
    setIsEditing(true);
  };

  const saveInfo = () => updateMutation.mutate({ name: editName, endpoint: editEndpoint });

  const saveSecrets = () => {
    if (!secrets.appKey || !secrets.appSecret || !secrets.consumerKey) {
      toast.error('All three secret fields are required');
      return;
    }
    updateMutation.mutate(secrets);
    setShowSecrets(false);
    setSecrets({ appKey: '', appSecret: '', consumerKey: '' });
  };

  const handleDelete = async () => {
    if (!credential) return;
    const domainCount = credential.domains.length;
    if (domainCount > 0) { toast.error(`Unlink all ${domainCount} domain(s) before deleting`); return; }
    if (await confirm({ title: 'Delete Credential', message: `Delete "${credential.name}"? This cannot be undone.`, confirmLabel: 'Delete', variant: 'danger' })) {
      deleteMutation.mutate();
    }
  };

  if (isLoading) {
    return <div className="p-8 flex justify-center py-24"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>;
  }

  if (!credential) {
    return (
      <div className="p-8 max-w-5xl mx-auto">
        <button onClick={() => navigate('/ovh')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> Back to OVH Credentials
        </button>
        <div className="text-center py-24 text-gray-400">Credential not found</div>
      </div>
    );
  }

  const domainCount = credential.domains.length;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/ovh')} className="flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> Back to OVH Credentials
      </button>

      {/* Header */}
      <div className="flex items-center mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-blue-500/20">
            <CloudIcon className="h-7 w-7 text-blue-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">{credential.name}</h1>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-xs px-2 py-0.5 rounded bg-gray-700 text-gray-300">{credential.endpoint}</span>
              {credential.isActive ? (
                <span className="flex items-center text-xs text-green-400"><CheckCircleIcon className="h-3.5 w-3.5 mr-0.5" />Active</span>
              ) : (
                <span className="flex items-center text-xs text-red-400"><XCircleIcon className="h-3.5 w-3.5 mr-0.5" />Inactive</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-gray-700/50">
        {TAB_CONFIG.map(({ key, label, Icon }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              activeTab === key ? 'bg-primary-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white'
            }`}>
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 p-8">
        {activeTab === 'general' && (
          <OvhGeneralTab credential={credential} isEditing={isEditing} editName={editName}
            editEndpoint={editEndpoint} setEditName={setEditName} setEditEndpoint={setEditEndpoint}
            onStartEdit={startEditing} onSave={saveInfo} onCancel={() => setIsEditing(false)}
            showSecrets={showSecrets} setShowSecrets={setShowSecrets} secrets={secrets}
            setSecrets={setSecrets} onSaveSecrets={saveSecrets} />
        )}
        {activeTab === 'domains' && (
          <DomainsTab domains={credential.domains} navigate={navigate} />
        )}
        {activeTab === 'advanced' && (
          <AdvancedTab domainCount={domainCount} onDelete={handleDelete} />
        )}
      </div>
    </div>
  );
}

/* ---- Small inline sub-components ---- */

interface DomainsTabProps {
  domains: { id: string; name: string; provider?: string }[];
  navigate: (path: string) => void;
}

function DomainsTab({ domains, navigate }: DomainsTabProps) {
  if (!domains.length) {
    return (
      <div className="text-center py-12">
        <GlobeAltIcon className="h-10 w-10 text-gray-500 mx-auto mb-3" />
        <p className="text-gray-400">No domains linked to this credential</p>
        <p className="text-sm text-gray-500 mt-1">Assign this credential to a domain in the domain settings.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider mb-4">Linked Domains</h3>
      {domains.map((d) => (
        <button key={d.id} onClick={() => navigate(`/domains/${d.id}`)}
          className="w-full flex items-center justify-between p-4 bg-gray-900/50 rounded-lg hover:bg-gray-700/50 transition-colors text-left">
          <div className="flex items-center gap-3">
            <GlobeAltIcon className="h-5 w-5 text-cyan-400" />
            <span className="text-white">{d.name}</span>
          </div>
          {d.provider && <span className="text-xs px-2 py-1 rounded bg-gray-700 text-gray-300">{d.provider}</span>}
        </button>
      ))}
    </div>
  );
}

interface AdvancedTabProps { domainCount: number; onDelete: () => void }

function AdvancedTab({ domainCount, onDelete }: AdvancedTabProps) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
        <h3 className="text-red-400 font-medium">Danger Zone</h3>
      </div>
      <div className="border border-red-500/20 rounded-lg p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-300">Delete this credential</p>
            {domainCount > 0 ? (
              <p className="text-xs text-yellow-400 mt-0.5">Unlink all {domainCount} domain(s) first before deleting.</p>
            ) : (
              <p className="text-xs text-gray-500 mt-0.5">This action cannot be undone.</p>
            )}
          </div>
          <button onClick={onDelete} disabled={domainCount > 0}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            <TrashIcon className="h-4 w-4" /> Delete
          </button>
        </div>
      </div>
    </div>
  );
}
