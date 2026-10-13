// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, FormEvent } from 'react';
import { DNS_CREDENTIALS_PATH, DNS_CREDENTIALS_PARENT, dnsCredentialPath } from '../../lib/dnsCredentialsPaths';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CloudIcon } from '@heroicons/react/24/outline';
import type { AxiosError, AxiosResponse } from 'axios';
import { ovhApi } from '../../services/api';
import NewPageHeader from '../../components/NewPageHeader';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { useFormDraft } from '../../hooks/useFormDraft';
import { endpoints, PROVIDERS, CLOUDFLARE_TOKENS_URL, CLOUDFLARE_PERMISSIONS } from './OvhCredentialForm';
import type { DnsProviderType } from '../../types/models';

const INPUT_CLASS =
  'w-full px-4 py-2.5 bg-surface-tertiary border rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50';
const INPUT_OK = 'border-border-secondary';
const INPUT_ERR = 'border-red-500';

const DRAFT_KEY = 'ovhCredentialNew.draft';

interface DraftState {
  provider: DnsProviderType;
  name: string;
  endpoint: string;
  appKey: string;
  appSecret: string;
  consumerKey: string;
  apiToken: string;
  zoneApiToken: string;
}

const INITIAL_DRAFT: DraftState = {
  provider: 'OVH', name: '', endpoint: 'ovh-eu', appKey: '', appSecret: '', consumerKey: '', apiToken: '', zoneApiToken: '',
};

interface FieldErrors { name?: string; appKey?: string; appSecret?: string; consumerKey?: string; apiToken?: string }

export default function OvhCredentialNew() {
  const { t } = useTranslation(['ovh', 'common']);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [draft, setDraft, clearDraft] = useFormDraft<DraftState>(DRAFT_KEY, INITIAL_DRAFT, {
    sensitiveFields: ['appKey', 'appSecret', 'consumerKey', 'apiToken', 'zoneApiToken'],
  });
  const [errors, setErrors] = useState<FieldErrors>({});

  const isCloudflare = draft.provider === 'CLOUDFLARE';
  const isDirty = !!(draft.name || draft.appKey || draft.appSecret || draft.consumerKey || draft.apiToken || draft.zoneApiToken);
  const { confirmLeave } = useUnsavedChanges(isDirty);

  const createMutation = useMutation<AxiosResponse, AxiosError<{ error?: string }>, Record<string, unknown>>({
    mutationFn: (data) => ovhApi.createCredential(data),
    onSuccess: (r) => {
      toast.success(t('ovh:toasts.created'));
      queryClient.invalidateQueries({ queryKey: ['ovh-credentials'] });
      clearDraft();
      const newId = (r.data as { id?: string })?.id;
      navigate(newId ? dnsCredentialPath(newId) : DNS_CREDENTIALS_PATH);
    },
    onError: (e) => toast.error(e.response?.data?.error || t('ovh:toasts.createFailed')),
  });

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!draft.name.trim()) e.name = t('ovh:form.nameRequired');
    if (isCloudflare) {
      if (!draft.apiToken.trim()) e.apiToken = t('ovh:cloudflare.tokenRequired');
      return e;
    }
    if (!draft.appKey.trim()) e.appKey = t('ovh:form.appKeyRequired');
    if (!draft.appSecret.trim()) e.appSecret = t('ovh:form.appSecretRequired');
    if (!draft.consumerKey.trim()) e.consumerKey = t('ovh:form.consumerKeyRequired');
    return e;
  };

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) return;
    // Whitelisted payload per provider: never a field of the other provider (the API is strict).
    createMutation.mutate(isCloudflare
      ? { provider: 'CLOUDFLARE', name: draft.name.trim(), apiToken: draft.apiToken.trim(), ...(draft.zoneApiToken.trim() ? { zoneApiToken: draft.zoneApiToken.trim() } : {}) }
      : { provider: 'OVH', name: draft.name.trim(), endpoint: draft.endpoint, appKey: draft.appKey.trim(), appSecret: draft.appSecret.trim(), consumerKey: draft.consumerKey.trim() });
  };

  const handleCancel = () => {
    if (!confirmLeave()) return;
    clearDraft();
    navigate(DNS_CREDENTIALS_PATH);
  };

  const set = <K extends keyof DraftState>(key: K, value: DraftState[K]) => {
    setDraft({ ...draft, [key]: value });
    if (errors[key as keyof FieldErrors]) setErrors({ ...errors, [key]: undefined });
  };

  const busy = createMutation.isPending;

  return (
    <div className="p-4 sm:p-8">
      <div className="max-w-3xl mx-auto">
        <NewPageHeader
          title={t('ovh:newCredential')}
          description={t('ovh:newCredentialDescription')}
          icon={CloudIcon}
          crumbs={[{ label: t('ovh:parentCrumb'), to: DNS_CREDENTIALS_PARENT }, { label: t('ovh:title'), to: DNS_CREDENTIALS_PATH }, { label: t('ovh:newCredential') }]}
        />

        {/* How-to banner, per provider */}
        {isCloudflare ? (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 mb-6" data-testid="cloudflare-help">
            <h3 className="text-amber-300 font-medium mb-2">{t('ovh:cloudflare.howToTitle')}</h3>
            <ol className="text-sm text-content-secondary space-y-1 list-decimal list-inside">
              <li>{t('ovh:cloudflare.howToStep1')} <a href={CLOUDFLARE_TOKENS_URL} target="_blank" rel="noreferrer" className="text-primary-400 hover:underline">{CLOUDFLARE_TOKENS_URL}</a></li>
              <li>{t('ovh:cloudflare.howToStep2')} <code className="font-mono text-content-primary">{CLOUDFLARE_PERMISSIONS.join(' + ')}</code></li>
              <li>{t('ovh:cloudflare.howToStep3')}</li>
            </ol>
            <p className="text-xs text-amber-300 mt-2 font-medium">{t('ovh:cloudflare.neverGlobalKey')}</p>
          </div>
        ) : (
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-xl p-4 mb-6">
            <h3 className="text-blue-400 font-medium mb-2">{t('ovh:form.howToTitle')}</h3>
            <ol className="text-sm text-content-secondary space-y-1 list-decimal list-inside">
              <li>{t('ovh:form.howToStep1')}</li>
              <li>{t('ovh:form.howToStep2')}</li>
              <li>{t('ovh:form.howToStep3')}</li>
            </ol>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-surface-secondary rounded-xl border border-border p-8 space-y-6">
          {/* Provider */}
          <div>
            <label htmlFor="dns-provider" className="block text-sm text-content-secondary mb-1">{t('ovh:provider')}</label>
            <select id="dns-provider" value={draft.provider}
              onChange={(e) => { setDraft({ ...draft, provider: e.target.value as DnsProviderType }); setErrors({}); }}
              className={`${INPUT_CLASS} ${INPUT_OK}`} disabled={busy}>
              {PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>

          {/* Name */}
          <div>
            <label htmlFor="ovh-name" className="block text-sm text-content-secondary mb-1">{t('ovh:general.name')} *</label>
            <input id="ovh-name" type="text" value={draft.name}
              onChange={(e) => set('name', e.target.value)} placeholder={t('ovh:form.namePlaceholder')}
              className={`${INPUT_CLASS} ${errors.name ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.name} aria-describedby={errors.name ? 'ovh-name-error' : undefined} />
            {errors.name && <p id="ovh-name-error" className="text-xs text-red-400 mt-1">{errors.name}</p>}
          </div>

          {isCloudflare ? (<>
          <div>
            <label htmlFor="cf-token" className="block text-sm text-content-secondary mb-1">{t('ovh:cloudflare.apiToken')} *</label>
            <input id="cf-token" type="password" value={draft.apiToken} autoComplete="off"
              onChange={(e) => set('apiToken', e.target.value)}
              className={`${INPUT_CLASS} font-mono ${errors.apiToken ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.apiToken} />
            {errors.apiToken && <p className="text-xs text-red-400 mt-1">{errors.apiToken}</p>}
            <p className="text-xs text-content-muted mt-1">{t('ovh:cloudflare.apiTokenHint')}</p>
          </div>
          <div>
            <label htmlFor="cf-zone-token" className="block text-sm text-content-secondary mb-1">{t('ovh:cloudflare.zoneApiToken')}</label>
            <input id="cf-zone-token" type="password" value={draft.zoneApiToken} autoComplete="off"
              onChange={(e) => set('zoneApiToken', e.target.value)}
              className={`${INPUT_CLASS} font-mono ${INPUT_OK}`} disabled={busy} />
            <p className="text-xs text-content-muted mt-1">{t('ovh:cloudflare.zoneApiTokenHint')}</p>
          </div>
          </>) : (<>
          {/* Endpoint */}
          <div>
            <label htmlFor="ovh-endpoint" className="block text-sm text-content-secondary mb-1">{t('ovh:general.endpoint')}</label>
            <select id="ovh-endpoint" value={draft.endpoint}
              onChange={(e) => set('endpoint', e.target.value)}
              className={`${INPUT_CLASS} ${INPUT_OK}`} disabled={busy}>
              {endpoints.map((ep) => (
                <option key={ep.value} value={ep.value}>{ep.label}</option>
              ))}
            </select>
          </div>

          {/* API Keys */}
          <div>
            <label htmlFor="ovh-appkey" className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.appKey')} *</label>
            <input id="ovh-appkey" type="text" value={draft.appKey}
              onChange={(e) => set('appKey', e.target.value)}
              className={`${INPUT_CLASS} font-mono ${errors.appKey ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.appKey} />
            {errors.appKey && <p className="text-xs text-red-400 mt-1">{errors.appKey}</p>}
          </div>

          <div>
            <label htmlFor="ovh-appsecret" className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.appSecret')} *</label>
            <input id="ovh-appsecret" type="password" value={draft.appSecret}
              onChange={(e) => set('appSecret', e.target.value)}
              className={`${INPUT_CLASS} font-mono ${errors.appSecret ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.appSecret} />
            {errors.appSecret && <p className="text-xs text-red-400 mt-1">{errors.appSecret}</p>}
          </div>

          <div>
            <label htmlFor="ovh-consumerkey" className="block text-sm text-content-secondary mb-1">{t('ovh:secrets.consumerKey')} *</label>
            <input id="ovh-consumerkey" type="password" value={draft.consumerKey}
              onChange={(e) => set('consumerKey', e.target.value)}
              className={`${INPUT_CLASS} font-mono ${errors.consumerKey ? INPUT_ERR : INPUT_OK}`} disabled={busy}
              aria-invalid={!!errors.consumerKey} />
            {errors.consumerKey && <p className="text-xs text-red-400 mt-1">{errors.consumerKey}</p>}
          </div>
          </>)}

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button type="button" onClick={handleCancel} disabled={busy}
              className="px-4 py-2 text-content-secondary hover:text-content-primary disabled:opacity-50">
              {t('common:cancel')}
            </button>
            <button type="submit" disabled={busy}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 rounded-lg text-white disabled:opacity-50">
              {busy ? t('common:creating') : t('ovh:form.createCredential')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
