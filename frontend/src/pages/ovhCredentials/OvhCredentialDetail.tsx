import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ovhApi } from '../../services/api';
import { useConfirm } from '../../components/ConfirmModal';
import OvhGeneralTab from './OvhGeneralTab';
import type { CredentialDetail } from './OvhGeneralTab';
import {
  ArrowLeftIcon, CloudIcon, CheckCircleIcon, XCircleIcon,
  AdjustmentsHorizontalIcon, GlobeAltIcon, ExclamationTriangleIcon,
  TrashIcon, KeyIcon, ArrowPathIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';

type TabKey = 'general' | 'secrets' | 'domains' | 'advanced';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: AdjustmentsHorizontalIcon,
  secrets: KeyIcon,
  domains: GlobeAltIcon,
  advanced: ExclamationTriangleIcon,
};

export default function OvhCredentialDetail() {
  const { t } = useTranslation(['ovh', 'common']);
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

  const testMutation = useMutation({
    mutationFn: () => ovhApi.testConnection(id!),
    onSuccess: (r: AxiosResponse<{ success: boolean; message?: string }>) => {
      if (r.data.success) toast.success('Connection successful');
      else toast.error(r.data.message || 'Connection failed');
      refreshQueries();
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || 'Test failed'),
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

  const toggleActive = () => {
    if (!credential) return;
    updateMutation.mutate({ isActive: !credential.isActive });
  };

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
        <button onClick={() => navigate('/ovh')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-4">
          <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('ovh:title')}
        </button>
        <div className="text-center py-24 text-content-secondary">{t('common:errors.notFound')}</div>
      </div>
    );
  }

  const domainCount = credential.domains.length;

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <button onClick={() => navigate('/ovh')} className="flex items-center gap-2 text-content-secondary hover:text-content-primary mb-6 transition-colors">
        <ArrowLeftIcon className="h-4 w-4" /> {t('common:back')} {t('ovh:title')}
      </button>

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-xl bg-blue-500/20">
            <CloudIcon className="h-7 w-7 text-blue-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-content-primary">{credential.name}</h1>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{credential.endpoint}</span>
              {credential.isActive ? (
                <span className="flex items-center text-xs text-green-400"><CheckCircleIcon className="h-3.5 w-3.5 mr-0.5" />Active</span>
              ) : (
                <span className="flex items-center text-xs text-red-400"><XCircleIcon className="h-3.5 w-3.5 mr-0.5" />Inactive</span>
              )}
            </div>
          </div>
        </div>
        <button onClick={() => testMutation.mutate()} disabled={testMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${testMutation.isPending ? 'animate-spin' : ''}`} />
          {t('ovh:testConnection')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-8 pb-4 border-b border-border/50">
        {(['general', 'secrets', 'domains', 'advanced'] as TabKey[]).map((key) => {
          const TabIcon = TAB_ICONS[key];
          return (
            <button key={key} onClick={() => setActiveTab(key)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activeTab === key ? 'bg-primary-600 text-content-primary' : 'bg-surface-secondary text-content-secondary hover:bg-surface-tertiary hover:text-content-primary'
              }`}>
              <TabIcon className="h-4 w-4" />
              {t(`ovh:tabs.${key}`)}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-surface-secondary rounded-xl border border-border p-8">
        {activeTab === 'general' && (
          <OvhGeneralTab credential={credential} isEditing={isEditing} editName={editName}
            editEndpoint={editEndpoint} setEditName={setEditName} setEditEndpoint={setEditEndpoint}
            onStartEdit={startEditing} onSave={saveInfo} onCancel={() => setIsEditing(false)}
            onToggleActive={toggleActive} />
        )}
        {activeTab === 'secrets' && (
          <SecretsTab secrets={secrets} setSecrets={setSecrets} onSave={saveSecrets} />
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
        <GlobeAltIcon className="h-10 w-10 text-content-muted mx-auto mb-3" />
        <p className="text-content-secondary">No domains linked to this credential</p>
        <p className="text-sm text-content-muted mt-1">Assign this credential to a domain in the domain settings.</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">Linked Domains</h3>
      {domains.map((d) => (
        <button key={d.id} onClick={() => navigate(`/domains/${d.id}`)}
          className="w-full flex items-center justify-between p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary/50 transition-colors text-left">
          <div className="flex items-center gap-3">
            <GlobeAltIcon className="h-5 w-5 text-cyan-400" />
            <span className="text-content-primary">{d.name}</span>
          </div>
          {d.provider && <span className="text-xs px-2 py-1 rounded bg-surface-tertiary text-content-secondary">{d.provider}</span>}
        </button>
      ))}
    </div>
  );
}

const INPUT_CLS = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary font-mono focus:outline-none focus:ring-2 focus:ring-primary-500/50';

function SecretsTab({ secrets, setSecrets, onSave }: {
  secrets: { appKey: string; appSecret: string; consumerKey: string };
  setSecrets: (v: { appKey: string; appSecret: string; consumerKey: string }) => void;
  onSave: () => void;
}) {
  const { t } = useTranslation(['ovh', 'common']);
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('ovh:secrets.updateSecrets')}</h3>
        <p className="text-xs text-content-muted mb-4">{t('ovh:secrets.allFieldsRequired')}</p>
      </div>
      <div className="space-y-4">
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.appKey')}</label>
          <input type="text" value={secrets.appKey} onChange={e => setSecrets({ ...secrets, appKey: e.target.value })}
            placeholder="Enter new app key" className={INPUT_CLS} />
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.appSecret')}</label>
          <input type="password" value={secrets.appSecret} onChange={e => setSecrets({ ...secrets, appSecret: e.target.value })}
            placeholder="Enter new app secret" className={INPUT_CLS} />
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.consumerKey')}</label>
          <input type="password" value={secrets.consumerKey} onChange={e => setSecrets({ ...secrets, consumerKey: e.target.value })}
            placeholder="Enter new consumer key" className={INPUT_CLS} />
        </div>
      </div>
      <div className="flex justify-end">
        <button onClick={onSave} className="px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 transition-colors">
          {t('ovh:secrets.saveSecrets')}
        </button>
      </div>
    </div>
  );
}

interface AdvancedTabProps { domainCount: number; onDelete: () => void }

function AdvancedTab({ domainCount, onDelete }: AdvancedTabProps) {
  const { t } = useTranslation(['ovh', 'common']);
  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <ExclamationTriangleIcon className="h-5 w-5 text-red-400" />
        <h3 className="text-red-400 font-medium">{t('common:dangerZone')}</h3>
      </div>
      <div className="border border-red-500/20 rounded-lg p-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-content-secondary">{t('ovh:advanced.deleteCredential')}</p>
            {domainCount > 0 ? (
              <p className="text-xs text-yellow-400 mt-0.5">{t('ovh:advanced.unlinkDomainsFirst')}</p>
            ) : (
              <p className="text-xs text-content-muted mt-0.5">This action cannot be undone.</p>
            )}
          </div>
          <button onClick={onDelete} disabled={domainCount > 0}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-content-primary rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
            <TrashIcon className="h-4 w-4" /> {t('common:delete')}
          </button>
        </div>
      </div>
    </div>
  );
}
