// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { DNS_CREDENTIALS_PATH } from '../../lib/dnsCredentialsPaths';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ovhApi, settingsApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import DetailLayout from '../../components/DetailLayout';
import DangerZone from '../../components/DangerZone';
import OvhGeneralTab from './OvhGeneralTab';
import type { CredentialDetail } from './OvhGeneralTab';
import {
  CloudIcon, CheckCircleIcon, XCircleIcon,
  AdjustmentsHorizontalIcon, GlobeAltIcon, KeyIcon, ArrowPathIcon,
} from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { deletionMessage } from '../../lib/deletionImpact';

type TabKey = 'general' | 'secrets' | 'domains';

const TAB_ICONS: Record<TabKey, React.ComponentType<{ className?: string }>> = {
  general: AdjustmentsHorizontalIcon,
  secrets: KeyIcon,
  domains: GlobeAltIcon,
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
  const [secrets, setSecrets] = useState({ appKey: '', appSecret: '', consumerKey: '' });

  const { data: credential, isLoading } = useQuery<CredentialDetail>({
    queryKey: ['ovh-credential', id],
    queryFn: () => ovhApi.getCredential(id!).then((r: AxiosResponse) => r.data),
    enabled: !!id,
  });
  // U2: the ACME hub credential (Settings → ACME) must never be deleted — every cert issuance depends on it.
  const { data: appSettings } = useQuery<{ acmeCredentialId?: string | null }>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((r: AxiosResponse) => r.data),
  });
  const isHub = !!id && appSettings?.acmeCredentialId === id;

  const refreshQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['ovh-credential', id] });
    queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
  };

  const updateMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => ovhApi.updateCredential(id!, data),
    onSuccess: () => { toast.success(t('ovh:detail.updated')); refreshQueries(); setIsEditing(false); },
    onError: (e) => toast.error(e.response?.data?.error || t('ovh:detail.updateFailed')),
  });

  const testMutation = useMutation({
    mutationFn: () => ovhApi.testConnection(id!),
    onSuccess: (r: AxiosResponse<{ success: boolean; message?: string }>) => {
      if (r.data.success) toast.success(t('ovh:detail.connectionOk'));
      else toast.error(r.data.message || t('ovh:detail.connectionFailed'));
      refreshQueries();
    },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('ovh:detail.testFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => ovhApi.deleteCredential(id!),
    onSuccess: () => { toast.success(t('ovh:detail.deleted')); refreshQueries(); navigate(DNS_CREDENTIALS_PATH); },
    onError: (e: AxiosError<{ error?: string }>) => toast.error(e.response?.data?.error || t('ovh:detail.deleteFailed')),
  });

  const startEditing = () => {
    if (!credential) return;
    setEditName(credential.name);
    setEditEndpoint(credential.endpoint ?? 'ovh-eu');
    setIsEditing(true);
  };

  const saveInfo = () => updateMutation.mutate({ name: editName, endpoint: editEndpoint });

  const toggleActive = () => {
    if (!credential) return;
    updateMutation.mutate({ isActive: !credential.isActive });
  };

  const saveSecrets = () => {
    if (!secrets.appKey || !secrets.appSecret || !secrets.consumerKey) {
      toast.error(t('ovh:detail.secretsRequired'));
      return;
    }
    updateMutation.mutate(secrets);
    setSecrets({ appKey: '', appSecret: '', consumerKey: '' });
  };

  const handleDelete = async () => {
    if (!credential) return;
    const domainCount = credential.domains.length;
    if (isHub) { toast.error(t('ovh:advanced.hubBlocked')); return; }
    if (domainCount > 0) { toast.error(t('ovh:advanced.unlinkDomainsFirst')); return; }
    if (await confirm({ title: t('ovh:detail.deleteConfirmTitle'), message: deletionMessage({ intro: t('ovh:detail.deleteIntro', { name: credential.name }), footer: t('ovh:detail.cannotUndo') }), confirmLabel: t('common:delete'), variant: 'danger' })) {
      deleteMutation.mutate();
    }
  };

  const back = { label: t('common:back'), onClick: () => navigate(DNS_CREDENTIALS_PATH) };
  if (isLoading) return <DetailLayout back={back} icon={null} title="" loading />;
  if (!credential) return <DetailLayout back={back} icon={null} title="" notFound={{ label: t('common:errors.notFound') }} />;

  const domainCount = credential.domains.length;

  return (
    <DetailLayout
      maxWidth="5xl"
      back={back}
      icon={<div className="p-3 rounded-xl bg-cat-blue-badge"><CloudIcon className="h-7 w-7 text-cat-blue-accent" /></div>}
      title={credential.name}
      badges={<>
        <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{credential.provider === 'CLOUDFLARE' ? 'Cloudflare' : `OVH · ${credential.endpoint ?? 'ovh-eu'}`}</span>
        {credential.isActive ? (
          <span className="flex items-center text-xs text-success"><CheckCircleIcon className="h-3.5 w-3.5 mr-0.5" />{t('common:status.active')}</span>
        ) : (
          <span className="flex items-center text-xs text-danger"><XCircleIcon className="h-3.5 w-3.5 mr-0.5" />{t('common:status.inactive')}</span>
        )}
      </>}
      actions={
        <button onClick={() => testMutation.mutate()} disabled={testMutation.isPending}
          className="flex items-center gap-2 px-4 py-2 bg-cat-blue-badge text-cat-blue-accent rounded-lg hover:bg-cat-blue-hover transition-colors disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${testMutation.isPending ? 'animate-spin' : ''}`} />
          {t('ovh:testConnection')}
        </button>
      }
      dangerZone={<DangerZone heading={t('ovh:advanced.deleteCredential')}
        description={<>
          {isHub && <p className="text-danger" role="alert">{t('ovh:advanced.hubBlocked')}</p>}
          {domainCount > 0 && <p className="text-warning">{t('ovh:advanced.unlinkDomainsFirst', { count: domainCount })}</p>}
          {!isHub && domainCount === 0 && <p>{t('ovh:advanced.cannotUndo')}</p>}
        </>}
        action={{ label: t('common:delete'), onClick: handleDelete, disabled: isHub || domainCount > 0 }} />}
      tabs={{
        items: (['general', 'secrets', 'domains'] as TabKey[]).map((key) => ({ key, icon: TAB_ICONS[key], label: t(`ovh:tabs.${key}`) })),
        active: activeTab,
        onChange: (key) => setActiveTab(key as TabKey),
      }}
    >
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
    </DetailLayout>
  );
}

/* ---- Small inline sub-components ---- */

interface DomainsTabProps {
  domains: { id: string; name: string }[];
  navigate: (path: string) => void;
}

function DomainsTab({ domains, navigate }: DomainsTabProps) {
  const { t } = useTranslation(['ovh']);
  if (!domains.length) {
    return (
      <div className="text-center py-12">
        <GlobeAltIcon className="h-10 w-10 text-content-muted mx-auto mb-3" />
        <p className="text-content-secondary">{t('ovh:detail.noDomains')}</p>
        <p className="text-sm text-content-muted mt-1">{t('ovh:detail.noDomainsHint')}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-content-secondary uppercase tracking-wider mb-4">{t('ovh:general.domains')}</h3>
      {domains.map((d) => (
        <button key={d.id} onClick={() => navigate(`/domains/${d.id}`)}
          className="w-full flex items-center justify-between p-4 bg-surface-tertiary rounded-lg hover:bg-surface-tertiary/50 transition-colors text-left">
          <div className="flex items-center gap-3">
            <GlobeAltIcon className="h-5 w-5 text-accent" />
            <span className="text-content-primary">{d.name}</span>
          </div>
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
            placeholder={t('ovh:secrets.appKeyPlaceholder')} className={INPUT_CLS} />
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.appSecret')}</label>
          <input type="password" value={secrets.appSecret} onChange={e => setSecrets({ ...secrets, appSecret: e.target.value })}
            placeholder={t('ovh:secrets.appSecretPlaceholder')} className={INPUT_CLS} />
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.consumerKey')}</label>
          <input type="password" value={secrets.consumerKey} onChange={e => setSecrets({ ...secrets, consumerKey: e.target.value })}
            placeholder={t('ovh:secrets.consumerKeyPlaceholder')} className={INPUT_CLS} />
        </div>
      </div>
      <div className="flex justify-end">
        <button onClick={onSave} className="px-4 py-2 bg-primary-700 text-white rounded-lg hover:bg-primary-800 transition-colors">
          {t('ovh:secrets.saveSecrets')}
        </button>
      </div>
    </div>
  );
}
