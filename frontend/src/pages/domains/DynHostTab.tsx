// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dynhostApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import type { Domain, DynHostProvider } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';
import { formatDateTime } from '../../utils/formatDate';
import DynHostOvhApiCredential from './DynHostOvhApiCredential';
import { DYNHOST_PROVIDERS } from './dynhostProviders';

interface DynHostConfigData {
  enabled: boolean;
  provider?: DynHostProvider;
  hostname?: string;
  checkInterval?: number;
  lastIp?: string | null;
  lastUpdate?: string | null;
  lastError?: string | null;
  hasCredentials?: boolean;
  error?: string;
}

interface DynHostFormState {
  enabled: boolean;
  provider: DynHostProvider;
  hostname: string;
  username: string;
  password: string;
  checkInterval: number | string;
}

interface DynHostTabProps {
  domain: Domain;
  publicIp: string | null;
}


const DYNHOST_FORM_INITIAL: DynHostFormState = {
  enabled: false, provider: 'OVH', hostname: '', username: '', password: '', checkInterval: 300,
};

export default function DynHostTab({ domain, publicIp }: DynHostTabProps) {
  const { t } = useTranslation(['domains', 'common']);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [dynhostForm, setDynhostForm] = useState<DynHostFormState>(DYNHOST_FORM_INITIAL);
  const [dynhostConfig, setDynhostConfig] = useState<DynHostConfigData | null>(null);

  const reloadConfig = (): void => {
    if (!domain?.id) return;
    dynhostApi.getConfig(domain.id)
      .then((res: AxiosResponse<DynHostConfigData>) => {
        setDynhostConfig(res.data);
        if (res.data && !res.data.error) {
          setDynhostForm({
            enabled: res.data.enabled,
            provider: (res.data.provider as DynHostProvider) || 'OVH',
            hostname: res.data.hostname || '',
            username: '', password: '',
            checkInterval: res.data.checkInterval || 300,
          });
        } else {
          setDynhostForm(DYNHOST_FORM_INITIAL);
        }
      })
      .catch(() => { setDynhostConfig(null); setDynhostForm(DYNHOST_FORM_INITIAL); });
  };

  useEffect(() => {
    reloadConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain?.id]);

  const saveDynhostMutation = useMutation({
    mutationFn: ({ domainId, data }: { domainId: string; data: Record<string, unknown> }) =>
      dynhostApi.saveConfig(domainId, data),
    onSuccess: () => {
      toast.success(t('domains:dynhost.saved'));
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      reloadConfig();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('domains:dynhost.saveFailed'));
    },
  });

  const deleteDynhostMutation = useMutation({
    mutationFn: (domainId: string) => dynhostApi.deleteConfig(domainId),
    onSuccess: () => {
      toast.success(t('domains:dynhost.deleted'));
      setDynhostConfig(null);
      setDynhostForm(DYNHOST_FORM_INITIAL);
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('domains:dynhost.deleteFailed'))),
  });

  const testDynhostMutation = useMutation({
    mutationFn: (domainId: string) => dynhostApi.testUpdate(domainId),
    onSuccess: (res: AxiosResponse<{ success: boolean; message?: string; error?: string }>) => {
      if (res.data.success) {
        toast.success(t('domains:dynhost.testUpdated', { message: res.data.message }));
      } else {
        toast.error(res.data.error || t('domains:dynhost.testUpdateFailed'));
      }
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || t('domains:dynhost.testFailed'));
    },
  });

  const handleSaveDynhost = (): void => {
    if (!domain) return;
    const isNewConfig = !dynhostConfig?.hasCredentials;
    const isOvhApi = dynhostForm.provider === 'OVH_API';
    if (isNewConfig && !isOvhApi && (!dynhostForm.username || !dynhostForm.password)) {
      toast.error(t('domains:dynhost.credentialsRequired'));
      return;
    }
    if (isOvhApi && !domain?.dnsCredentialId) {
      toast.error(t('domains:dynhost.selectCredentialFirst'));
      return;
    }
    const data: Record<string, unknown> = {
      provider: dynhostForm.provider || 'OVH',
      hostname: dynhostForm.hostname || domain.name,
      enabled: dynhostForm.enabled,
      checkInterval: parseInt(String(dynhostForm.checkInterval)) || 300,
    };
    if (dynhostForm.username && dynhostForm.password) {
      data.username = dynhostForm.username;
      data.password = dynhostForm.password;
    }
    saveDynhostMutation.mutate({ domainId: domain.id, data });
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface-tertiary/50 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-content-secondary">{t('domains:dynhost.currentPublicIp')}</span>
          <span className="font-mono text-link">{publicIp || t('common:loading')}</span>
        </div>
        {dynhostConfig?.lastIp && (
          <div className="flex items-center justify-between">
            <span className="text-sm text-content-secondary">{t('domains:dynhost.lastRecordedIp')}</span>
            <span className="font-mono text-green-400">{dynhostConfig.lastIp}</span>
          </div>
        )}
        {dynhostConfig?.lastUpdate && (
          <div className="flex items-center justify-between mt-2">
            <span className="text-sm text-content-secondary">{t('domains:dynhost.lastUpdate')}</span>
            <span className="text-neutral">{formatDateTime(dynhostConfig.lastUpdate)}</span>
          </div>
        )}
        {dynhostConfig?.lastError && (
          <div className="mt-2 p-2 bg-yellow-500/20 rounded text-yellow-300 text-sm">
            <span className="font-medium">{t('domains:dynhost.lastCheckFailed')}</span> {dynhostConfig.lastError}
          </div>
        )}
      </div>

      <div className="flex items-center">
        <label className="flex items-center">
          <input type="checkbox" checked={dynhostForm.enabled}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, enabled: e.target.checked })}
            className="mr-2" />
          <span className="text-sm text-content-secondary">{t('domains:dynhost.enable')}</span>
        </label>
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('domains:dynhost.provider')}</label>
        <select value={dynhostForm.provider}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDynhostForm({ ...dynhostForm, provider: e.target.value as DynHostProvider })}
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500">
          {DYNHOST_PROVIDERS.map((p) => (<option key={p.value} value={p.value}>{p.label}</option>))}
        </select>
      </div>

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('domains:dynhost.hostname')}</label>
        <input type="text" value={dynhostForm.hostname}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, hostname: e.target.value })}
          placeholder={domain.name}
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500" />
        <p className="text-xs text-content-muted mt-1">{t('domains:dynhost.hostnameHint')}</p>
      </div>

      {dynhostForm.provider === 'OVH_API' ? (
        <DynHostOvhApiCredential domain={domain} />
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1">
              {t('domains:wizard.dynhost.username')} {dynhostConfig?.hasCredentials ? (<span className="text-content-muted">{t('domains:dynhost.savedKeepEmpty')}</span>) : (<span className="text-red-400">*</span>)}
            </label>
            <input type="text" value={dynhostForm.username}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, username: e.target.value })}
              placeholder={dynhostConfig?.hasCredentials ? '--------' : t('domains:dynhost.usernamePlaceholder')}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500" />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1">
              {t('domains:wizard.dynhost.password')} {dynhostConfig?.hasCredentials ? (<span className="text-content-muted">{t('domains:dynhost.savedKeepEmpty')}</span>) : (<span className="text-red-400">*</span>)}
            </label>
            <input type="password" value={dynhostForm.password}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, password: e.target.value })}
              placeholder={dynhostConfig?.hasCredentials ? '--------' : t('domains:dynhost.passwordPlaceholder')}
              className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500" />
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm text-content-secondary mb-1">{t('domains:wizard.dynhost.interval')}</label>
        <input type="number" value={dynhostForm.checkInterval}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, checkInterval: e.target.value })}
          min="60"
          className="w-full px-4 py-2 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:border-primary-500" />
        <p className="text-xs text-content-muted mt-1">{t('domains:dynhost.intervalHint')}</p>
      </div>

      <div className="flex justify-between gap-3 mt-6">
        <div className="flex gap-2">
          {dynhostConfig && !dynhostConfig.error && (
            <>
              <button type="button" onClick={() => testDynhostMutation.mutate(domain.id)}
                className="px-4 py-2 bg-cyan-600 rounded-lg hover:bg-cyan-700 transition-colors text-white"
                disabled={testDynhostMutation.isPending}>
                {testDynhostMutation.isPending ? t('domains:dynhost.testing') : t('domains:dynhost.testUpdate')}
              </button>
              <button type="button" onClick={async () => { if (await confirm({ title: t('domains:dynhost.deleteDynhost'), message: t('domains:dynhost.deleteConfirmMessage'), confirmLabel: t('common:delete'), variant: 'danger' })) deleteDynhostMutation.mutate(domain.id); }}
                className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white">{t('common:delete')}</button>
            </>
          )}
        </div>
        <button type="button" onClick={handleSaveDynhost}
          className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          disabled={saveDynhostMutation.isPending}>
          {saveDynhostMutation.isPending ? t('common:saving') : t('domains:dynhost.saveDynhost')}
        </button>
      </div>
    </div>
  );
}
