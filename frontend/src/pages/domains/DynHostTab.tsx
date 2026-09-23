import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { dynhostApi } from '../../services/api';
import { useConfirm } from '../../hooks/useConfirm';
import { getApiErrorMessage } from '../../lib/apiError';
import type { Domain, DynHostProvider } from '../../types';
import type { AxiosError, AxiosResponse } from 'axios';
import { formatDateTime } from '../../utils/formatDate';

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
  onSwitchTab?: (tab: string) => void;
}

const DYNHOST_PROVIDERS: Array<{ value: DynHostProvider; label: string }> = [
  { value: 'OVH', label: 'OVH DynHost (Europe)' },
  { value: 'OVH_API', label: 'OVH API (Canada/Europe)' },
  { value: 'NOIP', label: 'No-IP' },
  { value: 'DYNDNS', label: 'DynDNS' },
  { value: 'CLOUDFLARE', label: 'Cloudflare' },
];

const DYNHOST_FORM_INITIAL: DynHostFormState = {
  enabled: false, provider: 'OVH', hostname: '', username: '', password: '', checkInterval: 300,
};

export default function DynHostTab({ domain, publicIp, onSwitchTab }: DynHostTabProps) {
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
      toast.success('DynHost configuration saved');
      queryClient.invalidateQueries({ queryKey: ['domains'] });
      reloadConfig();
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Failed to save DynHost config');
    },
  });

  const deleteDynhostMutation = useMutation({
    mutationFn: (domainId: string) => dynhostApi.deleteConfig(domainId),
    onSuccess: () => {
      toast.success('DynHost configuration deleted');
      setDynhostConfig(null);
      setDynhostForm(DYNHOST_FORM_INITIAL);
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to delete DynHost config')),
  });

  const testDynhostMutation = useMutation({
    mutationFn: (domainId: string) => dynhostApi.testUpdate(domainId),
    onSuccess: (res: AxiosResponse<{ success: boolean; message?: string; error?: string }>) => {
      if (res.data.success) {
        toast.success(`DynHost updated: ${res.data.message}`);
      } else {
        toast.error(res.data.error || 'Update failed');
      }
    },
    onError: (error: AxiosError<{ error?: string }>) => {
      toast.error(error.response?.data?.error || 'Test failed');
    },
  });

  const handleSaveDynhost = (): void => {
    if (!domain) return;
    const isNewConfig = !dynhostConfig?.hasCredentials;
    const isOvhApi = dynhostForm.provider === 'OVH_API';
    if (isNewConfig && !isOvhApi && (!dynhostForm.username || !dynhostForm.password)) {
      toast.error('Username and password are required for new DynHost configuration');
      return;
    }
    if (isOvhApi && !domain?.ovhCredentialId) {
      toast.error('Please link OVH credentials to this domain first (General tab)');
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
      <div className="bg-gray-700/50 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-400">Current Public IP</span>
          <span className="font-mono text-primary-400">{publicIp || 'Loading...'}</span>
        </div>
        {dynhostConfig?.lastIp && (
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-400">Last Recorded IP</span>
            <span className="font-mono text-green-400">{dynhostConfig.lastIp}</span>
          </div>
        )}
        {dynhostConfig?.lastUpdate && (
          <div className="flex items-center justify-between mt-2">
            <span className="text-sm text-gray-400">Last Update</span>
            <span className="text-gray-300">{formatDateTime(dynhostConfig.lastUpdate)}</span>
          </div>
        )}
        {dynhostConfig?.lastError && (
          <div className="mt-2 p-2 bg-yellow-500/20 rounded text-yellow-300 text-sm">
            <span className="font-medium">Last DynHost check failed:</span> {dynhostConfig.lastError}
          </div>
        )}
      </div>

      <div className="flex items-center">
        <label className="flex items-center">
          <input type="checkbox" checked={dynhostForm.enabled}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, enabled: e.target.checked })}
            className="mr-2" />
          <span className="text-sm text-gray-400">Enable DynHost</span>
        </label>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Provider</label>
        <select value={dynhostForm.provider}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDynhostForm({ ...dynhostForm, provider: e.target.value as DynHostProvider })}
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500">
          {DYNHOST_PROVIDERS.map((p) => (<option key={p.value} value={p.value}>{p.label}</option>))}
        </select>
      </div>

      <div>
        <label className="block text-sm text-gray-400 mb-1">Hostname</label>
        <input type="text" value={dynhostForm.hostname}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, hostname: e.target.value })}
          placeholder={domain.name}
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500" />
        <p className="text-xs text-gray-500 mt-1">The hostname to update (default: domain name)</p>
      </div>

      {dynhostForm.provider === 'OVH_API' ? (
        domain?.ovhCredentialId ? (
          <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg">
            <p className="text-sm text-green-300"><strong>OVH API mode:</strong> Uses the OVH credentials configured for this domain.</p>
          </div>
        ) : (
          <div className="p-4 bg-yellow-900/30 border border-yellow-600 rounded-lg">
            <p className="text-sm text-yellow-300"><strong>OVH API mode:</strong> No OVH credentials linked to this domain.</p>
            <p className="text-sm text-yellow-200 mt-2">Please go to the <strong>General</strong> tab and select an OVH Credential first.</p>
            <button type="button" onClick={() => onSwitchTab?.('general')}
              className="mt-3 px-3 py-1.5 bg-yellow-600 hover:bg-yellow-500 text-white text-sm rounded-lg transition-colors">Go to General Tab</button>
          </div>
        )
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Username {dynhostConfig?.hasCredentials ? (<span className="text-gray-500">(saved - leave empty to keep)</span>) : (<span className="text-red-400">*</span>)}
            </label>
            <input type="text" value={dynhostForm.username}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, username: e.target.value })}
              placeholder={dynhostConfig?.hasCredentials ? '--------' : 'username (required)'}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500" />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">
              Password {dynhostConfig?.hasCredentials ? (<span className="text-gray-500">(saved - leave empty to keep)</span>) : (<span className="text-red-400">*</span>)}
            </label>
            <input type="password" value={dynhostForm.password}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, password: e.target.value })}
              placeholder={dynhostConfig?.hasCredentials ? '--------' : 'password (required)'}
              className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500" />
          </div>
        </div>
      )}

      <div>
        <label className="block text-sm text-gray-400 mb-1">Check Interval (seconds)</label>
        <input type="number" value={dynhostForm.checkInterval}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDynhostForm({ ...dynhostForm, checkInterval: e.target.value })}
          min="60"
          className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-primary-500" />
        <p className="text-xs text-gray-500 mt-1">Minimum: 60 seconds (to avoid rate limiting)</p>
      </div>

      <div className="flex justify-between gap-3 mt-6">
        <div className="flex gap-2">
          {dynhostConfig && !dynhostConfig.error && (
            <>
              <button type="button" onClick={() => testDynhostMutation.mutate(domain.id)}
                className="px-4 py-2 bg-cyan-600 rounded-lg hover:bg-cyan-700 transition-colors text-white"
                disabled={testDynhostMutation.isPending}>
                {testDynhostMutation.isPending ? 'Testing...' : 'Test Update'}
              </button>
              <button type="button" onClick={async () => { if (await confirm({ title: 'Delete DynHost', message: 'Delete DynHost configuration?', confirmLabel: 'Delete', variant: 'danger' })) deleteDynhostMutation.mutate(domain.id); }}
                className="px-4 py-2 bg-red-600 rounded-lg hover:bg-red-700 transition-colors text-white">Delete</button>
            </>
          )}
        </div>
        <button type="button" onClick={handleSaveDynhost}
          className="px-4 py-2 bg-primary-600 rounded-lg hover:bg-primary-700 transition-colors text-white"
          disabled={saveDynhostMutation.isPending}>
          {saveDynhostMutation.isPending ? 'Saving...' : 'Save DynHost'}
        </button>
      </div>
    </div>
  );
}
