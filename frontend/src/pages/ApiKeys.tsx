import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  KeyIcon,
  PlusIcon,
  TrashIcon,
  ClipboardIcon,
  EyeSlashIcon,
  GlobeAltIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { apiKeysApi } from '../services/api';
import { useConfirm } from '../components/ConfirmModal';
import type { ApiKey } from '../types/models';
import { AxiosError, AxiosResponse } from 'axios';
import ApiKeyFormModal from './apiKeys/ApiKeyFormModal';
import { formatDate } from '../utils/formatDate';

export default function ApiKeys() {
  const { t } = useTranslation(['apikeys', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [showCreate, setShowCreate] = useState<boolean>(false);
  const [newToken, setNewToken] = useState<string | null>(null);

  const { data: apiKeys, isLoading } = useQuery<ApiKey[]>({
    queryKey: ['api-keys'],
    queryFn: () => apiKeysApi.list().then((r) => r.data),
  });

  const toggleMutation = useMutation<AxiosResponse<{ message: string }>, AxiosError<{ error?: string }>, string>({
    mutationFn: (id) => apiKeysApi.toggle(id),
    onSuccess: (response) => {
      toast.success(response.data.message);
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to toggle'),
  });

  const deleteMutation = useMutation<AxiosResponse<{ message: string }>, AxiosError<{ error?: string }>, string>({
    mutationFn: (id) => apiKeysApi.delete(id),
    onSuccess: (response) => {
      toast.success(response.data.message);
      queryClient.invalidateQueries({ queryKey: ['api-keys'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete'),
  });

  const copyToClipboard = (text: string): void => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };


  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-content-primary">{t('apikeys:title')}</h1>
          <p className="text-content-secondary">
            {t('apikeys:subtitle')}
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-content-primary rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          {t('apikeys:createApiKey')}
        </button>
      </div>

      {/* New token banner */}
      {newToken && (
        <div className="mb-6 bg-yellow-500/10 border border-yellow-500/50 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <EyeSlashIcon className="w-6 h-6 text-yellow-400 mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-yellow-400">{t('apikeys:saveApiKeyNow')}</p>
              <p className="text-sm text-yellow-400/80 mb-3">
                This token will only be shown once. Copy it to GridIPAM or your integration.
              </p>
              <div className="flex items-center gap-2 bg-surface-primary rounded-lg p-2">
                <code className="flex-1 text-sm font-mono text-green-400 break-all">{newToken}</code>
                <button onClick={() => copyToClipboard(newToken)} className="p-2 hover:bg-surface-tertiary rounded flex-shrink-0">
                  <ClipboardIcon className="w-5 h-5 text-content-secondary" />
                </button>
              </div>
              <button onClick={() => setNewToken(null)} className="mt-3 text-sm text-yellow-400/70 hover:text-yellow-400">
                {t('apikeys:dismiss')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Info cards row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-3">
            <GlobeAltIcon className="w-5 h-5 text-primary-400" />
            <h3 className="text-sm font-medium text-content-primary">{t('apikeys:exportEndpoint')}</h3>
          </div>
          <div className="flex items-center gap-2 mb-2">
            <code className="text-xs text-primary-400 bg-surface-primary px-2 py-1 rounded flex-1 truncate">GET /api/export/ipam</code>
            <button onClick={() => copyToClipboard(`${window.location.origin}/api/export/ipam`)} className="p-1 hover:bg-surface-tertiary rounded flex-shrink-0">
              <ClipboardIcon className="w-4 h-4 text-content-secondary" />
            </button>
          </div>
          <p className="text-xs text-content-muted">
            Header: <code className="text-content-secondary">Authorization: Bearer tm_sk_...</code>
          </p>
        </div>
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-3">
            <KeyIcon className="w-5 h-5 text-green-400" />
            <h3 className="text-sm font-medium text-content-primary">{t('apikeys:activeKeys')}</h3>
          </div>
          <div className="text-3xl font-bold text-content-primary">{apiKeys?.filter((k) => k.isActive).length || 0}</div>
          <p className="text-xs text-content-muted mt-1">{apiKeys?.length || 0} total keys configured</p>
        </div>
        <div className="bg-surface-secondary rounded-xl p-4 border border-border">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheckIcon className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-medium text-content-primary">{t('apikeys:security')}</h3>
          </div>
          <p className="text-xs text-content-secondary">
            Keys are hashed using SHA-256. Only the prefix is stored for identification. Restrict IPs for production use.
          </p>
        </div>
      </div>

      {/* API Keys list */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500"></div>
        </div>
      ) : apiKeys?.length === 0 ? (
        <div className="text-center py-12 bg-surface-secondary rounded-xl border border-border">
          <KeyIcon className="w-12 h-12 mx-auto mb-4 text-content-muted" />
          <p className="text-content-secondary">{t('apikeys:noKeys')}</p>
          <p className="text-sm text-content-muted">Create one to allow GridIPAM to fetch container IPs</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {apiKeys?.map((key) => (
            <div key={key.id} className="bg-surface-secondary rounded-xl p-4 border border-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${key.isActive ? 'bg-green-500/20' : 'bg-surface-tertiary'}`}>
                    <KeyIcon className={`w-5 h-5 ${key.isActive ? 'text-green-400' : 'text-content-muted'}`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-content-primary">{key.name}</span>
                      {key.isActive ? (
                        <span className="px-2 py-0.5 text-xs rounded bg-green-500/20 text-green-400">Active</span>
                      ) : (
                        <span className="px-2 py-0.5 text-xs rounded bg-surface-tertiary text-content-secondary">Disabled</span>
                      )}
                    </div>
                    <p className="text-sm text-content-muted font-mono">{key.keyPrefix}...</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleMutation.mutate(key.id)}
                    disabled={toggleMutation.isPending}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${key.isActive ? 'bg-green-600' : 'bg-gray-600'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${key.isActive ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                  <button
                    onClick={async () => { if (await confirm({ title: 'Revoke API Key', message: `Revoke API Key "${key.name}"? This cannot be undone.`, confirmLabel: 'Revoke', variant: 'danger' })) deleteMutation.mutate(key.id); }}
                    disabled={deleteMutation.isPending}
                    className="p-2 text-content-secondary hover:text-red-400 hover:bg-red-500/10 rounded-lg"
                  >
                    <TrashIcon className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-border grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-content-muted block mb-1">Scopes</span>
                  <div className="flex flex-wrap gap-1">
                    {key.scopes.map((scope) => (
                      <span key={scope} className="px-1.5 py-0.5 bg-surface-tertiary rounded text-content-secondary">{scope}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="text-content-muted block mb-1">{t('apikeys:allowedIps')}</span>
                  <span className="text-content-secondary">{key.allowedIps?.length > 0 ? key.allowedIps.join(', ') : 'All'}</span>
                </div>
                <div>
                  <span className="text-content-muted block mb-1">{t('common:time.lastUsed')}</span>
                  <span className="text-content-secondary">{key.lastUsedAt ? formatDate(key.lastUsedAt) : t('common:never')}</span>
                </div>
                <div>
                  <span className="text-content-muted block mb-1">Usage Count</span>
                  <span className="text-content-secondary">{key.usageCount || 0} requests</span>
                </div>
              </div>
              {key.description && <p className="mt-2 text-xs text-content-muted">{key.description}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <ApiKeyFormModal
          onClose={() => setShowCreate(false)}
          onCreated={(token: string) => {
            setNewToken(token);
            setShowCreate(false);
            queryClient.invalidateQueries({ queryKey: ['api-keys'] });
          }}
        />
      )}
    </div>
  );
}
