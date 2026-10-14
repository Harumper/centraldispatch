// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { settingsApi } from '../../services/api';
import AcmeHubSettings from './AcmeHubSettings';
import AcmeSummaryCard from './AcmeSummaryCard';
import AcmeServerSelector, { StagingBadge } from './AcmeServerSelector';
import { isStagingServer } from '../../lib/acmeServer';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import { CheckCircleIcon, ExclamationTriangleIcon, ShieldCheckIcon, EnvelopeIcon, ServerIcon } from '@heroicons/react/24/outline';
import type { AppSettings } from '../../types/models';

const inputClass = 'w-full bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500';

export default function AcmeSection() {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const [acmeEmail, setAcmeEmail] = useState('');
  const [acmeEmailEditing, setAcmeEmailEditing] = useState(false);
  const [dnsDelayBeforeCheck, setDnsDelayBeforeCheck] = useState<number>(30);
  const [dnsResolvers, setDnsResolvers] = useState('8.8.8.8:53, 1.1.1.1:53');
  const [dnsSettingsEditing, setDnsSettingsEditing] = useState(false);

  const { data: appSettings } = useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => settingsApi.getSettings().then((res) => res.data),
  });
  const { data: acmeStatus } = useAcmeStatus();

  useEffect(() => {
    if (!appSettings) return;
    if (appSettings.acmeEmail && !acmeEmailEditing) setAcmeEmail(appSettings.acmeEmail);
    if (!dnsSettingsEditing) {
      if (appSettings.dnsDelayBeforeCheck) setDnsDelayBeforeCheck(appSettings.dnsDelayBeforeCheck);
      if (appSettings.dnsResolvers) setDnsResolvers(appSettings.dnsResolvers.join(', '));
    }
  }, [appSettings]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateAcmeEmailMutation = useMutation({
    mutationFn: (email: string) => settingsApi.updateAcmeEmail(email),
    onSuccess: () => {
      toast.success(t('settings:acmeSection.emailUpdated'));
      setAcmeEmailEditing(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('settings:acmeSection.emailUpdateFailed')),
  });

  const updateDnsSettingsMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => settingsApi.updateSettings(data),
    onSuccess: () => {
      toast.success(t('settings:acmeSection.dnsUpdated'));
      setDnsSettingsEditing(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (err: { response?: { data?: { error?: string } } }) =>
      toast.error(err.response?.data?.error || t('settings:acmeSection.updateFailed')),
  });

  const handleSaveDnsSettings = () => {
    const resolversArray = dnsResolvers.split(',').map((r) => r.trim()).filter(Boolean);
    // A4: the challenge is chosen PER DOMAIN (certMode); DNS-01 is "configured" when a hub
    // credential exists (the backend derives acmeChallengeType/dnsProvider from it). Only the
    // propagation tuning is saved here; credential + zone are owned by AcmeHubSettings.
    updateDnsSettingsMutation.mutate({ dnsDelayBeforeCheck: dnsDelayBeforeCheck || 30, dnsResolvers: resolversArray });
  };

  const setEditingField = <T,>(setter: (v: T) => void) => (value: T) => {
    setter(value);
    setDnsSettingsEditing(true);
  };

  return (
    <div>
      <h2 className="text-lg font-semibold text-content-primary mb-4 flex items-center">
        <ShieldCheckIcon className="h-5 w-5 mr-2 text-green-400" />
        {t('settings:acmeSection.title')}
      </h2>

      <div className={`mb-4 p-3 rounded-lg flex items-center ${
        acmeStatus?.configured ? 'bg-green-500/10 border border-success-border' : 'bg-yellow-500/10 border border-yellow-500/30'
      }`}>
        {acmeStatus?.configured ? (
          <><CheckCircleIcon className="h-5 w-5 text-green-400 mr-2" /><span className="text-green-400">{t('settings:acmeSection.statusReady')}</span></>
        ) : (
          <><ExclamationTriangleIcon className="h-5 w-5 text-yellow-400 mr-2" /><span className="text-yellow-400">{t('settings:acmeSection.statusNeedEmail')}</span></>
        )}
      </div>
      <StagingBadge active={isStagingServer(appSettings?.acmeServer)} />
      <AcmeSummaryCard status={acmeStatus} />

      <div className="space-y-4">
        <div>
          <label className="block text-sm text-content-secondary mb-2 flex items-center">
            <EnvelopeIcon className="h-4 w-4 mr-1" />{t('settings:acmeSection.emailLabel')}
          </label>
          <p className="text-xs text-content-muted mb-2">
            {t('settings:acmeSection.emailHelp')}
          </p>
          <div className="flex gap-3">
            <input type="email" value={acmeEmail}
              onChange={(e) => { setAcmeEmail(e.target.value); setAcmeEmailEditing(true); }}
              placeholder="admin@yourdomain.com"
              className={`flex-1 bg-surface-tertiary border border-border-secondary rounded-lg px-4 py-2 text-content-primary focus:ring-2 focus:ring-primary-500 focus:border-transparent`}
            />
            <button onClick={() => updateAcmeEmailMutation.mutate(acmeEmail)}
              disabled={!acmeEmail || updateAcmeEmailMutation.isPending || acmeEmail === appSettings?.acmeEmail}
              className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
              {updateAcmeEmailMutation.isPending ? t('common:saving') : t('common:save')}
            </button>
          </div>
        </div>

        {/* A4: no global challenge radio any more — each domain picks DNS-01 (wildcard) or
            HTTP-01 (per host). This block is the DNS-01 emitter configuration. */}
        <div className="pt-4 border-t border-border">
          <label className="block text-sm text-content-secondary mb-2 flex items-center">
            <ServerIcon className="h-4 w-4 mr-1" />{t('settings:acmeSection.dns01ModeLabel')}
          </label>
          <div data-testid="dns01-state" className={`mb-3 p-3 rounded-lg text-sm flex items-center gap-2 ${acmeStatus?.dns01Configured ? 'bg-green-500/10 border border-success-border text-success' : 'bg-yellow-500/10 border border-yellow-500/30 text-yellow-300'}`}>
            {acmeStatus?.dns01Configured ? <CheckCircleIcon className="h-4 w-4" /> : <ExclamationTriangleIcon className="h-4 w-4" />}
            <span>
              {acmeStatus?.dns01Configured
                ? t('settings:acmeSection.dns01Ok')
                : t('settings:acmeSection.dns01Missing')}
              {acmeStatus?.certModes && ` ${t('settings:acmeSection.dns01Counts', { dns: acmeStatus.certModes.DNS_WILDCARD, http: acmeStatus.certModes.HTTP_PER_HOST })}`}
            </span>
          </div>
          <p className="text-xs text-content-muted mb-3">
            {t('settings:acmeSection.perDomainHelp')}
          </p>
          <AcmeHubSettings appSettings={appSettings} />

          <div className="bg-surface-tertiary/50 rounded-lg p-4 space-y-4 mt-4">
            <p className="text-xs text-content-muted">{t('settings:acmeSection.propagationHelp')}</p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-content-secondary mb-2">{t('settings:acmeSection.delayLabel')}</label>
                <input type="number" value={dnsDelayBeforeCheck} min="0" max="300"
                  onChange={(e) => setEditingField(setDnsDelayBeforeCheck)(parseInt(e.target.value) || 0)}
                  className={inputClass} />
              </div>
              <div>
                <label className="block text-sm text-content-secondary mb-2">{t('settings:acmeSection.resolversLabel')}</label>
                <input type="text" value={dnsResolvers} placeholder="8.8.8.8:53, 1.1.1.1:53"
                  onChange={(e) => setEditingField(setDnsResolvers)(e.target.value)}
                  className={inputClass} />
              </div>
            </div>
            <div className="flex justify-end">
              <button onClick={handleSaveDnsSettings}
                disabled={!dnsSettingsEditing || updateDnsSettingsMutation.isPending}
                className="px-4 py-2 bg-primary-600 hover:bg-primary-500 disabled:bg-surface-tertiary disabled:text-content-muted text-content-primary rounded-lg transition-colors">
                {updateDnsSettingsMutation.isPending ? t('common:saving') : t('settings:acmeSection.savePropagation')}
              </button>
            </div>
          </div>
        </div>

        <AcmeServerSelector current={appSettings?.acmeServer} />
      </div>
    </div>
  );
}
