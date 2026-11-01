// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { settingsApi, domainApi } from '../../services/api';
import { emissionSplit } from '../../lib/emissionSplit';
import AcmeHubSettings from './AcmeHubSettings';
import AcmeSummaryCard from './AcmeSummaryCard';
import AcmeServerSelector, { StagingBadge } from './AcmeServerSelector';
import { isStagingServer } from '../../lib/acmeServer';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import { CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import SettingsSection, { SettingsStack } from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
import type { AppSettings } from '../../types/models';

/** Settings › Certificats › Émission — settings socle: one SettingsSection per concern, each with its own SaveBar (same calls, same payloads). */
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
  // lot IA-4a: the domains' real split (hub / direct issuance / HTTP-01), from the list the TLS home reads too
  const { data: domains } = useQuery({ queryKey: ['domains'], queryFn: () => domainApi.getDomains().then((r) => r.data as Array<{ certificateType?: string; certMode?: string; acmeCredentialId?: string | null }>) });
  const split = domains ? emissionSplit(domains) : undefined;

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

  const savedEmail = appSettings?.acmeEmail ?? '';
  const resetPropagation = () => {
    setDnsDelayBeforeCheck(appSettings?.dnsDelayBeforeCheck || 30);
    setDnsResolvers(appSettings?.dnsResolvers ? appSettings.dnsResolvers.join(', ') : '8.8.8.8:53, 1.1.1.1:53');
    setDnsSettingsEditing(false);
  };
  const ready = !!acmeStatus?.configured;
  const dns01 = !!acmeStatus?.dns01Configured;

  return (
    <SettingsStack>
      <SettingsSection title={t('settings:acmeSection.title')} testId="acme-overview"
        actions={<span data-testid="acme-ready" className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded ${ready ? 'badge-success' : 'badge-warning'}`}>
          {ready ? <CheckCircleIcon className="h-4 w-4" /> : <ExclamationTriangleIcon className="h-4 w-4" />}
          {t(ready ? 'settings:acmeSection.statusReady' : 'settings:acmeSection.statusNeedEmail')}
        </span>}>
        <StagingBadge active={isStagingServer(appSettings?.acmeServer)} />
        <AcmeSummaryCard status={acmeStatus} masterTlsSource={appSettings?.masterTlsSource} />
      </SettingsSection>

      <SettingsSection title={t('settings:acmeSection.accountTitle')} testId="acme-account">
        <FormGrid>
          <FormRow id="acme-email" label={t('settings:acmeSection.emailLabel')} hint={t('settings:acmeSection.emailHelp')}>
            <input id="acme-email" type="email" value={acmeEmail} placeholder="admin@yourdomain.com" className={INPUT_CLASS_FORM}
              onChange={(e) => { setAcmeEmail(e.target.value); setAcmeEmailEditing(true); }} />
          </FormRow>
        </FormGrid>
        <SaveBar dirty={acmeEmail !== savedEmail} pending={updateAcmeEmailMutation.isPending} disabled={!acmeEmail}
          onSave={() => updateAcmeEmailMutation.mutate(acmeEmail)} onReset={() => { setAcmeEmail(savedEmail); setAcmeEmailEditing(false); }} />
      </SettingsSection>

      {/* A4: no global challenge radio any more — each domain picks DNS-01 (wildcard) or HTTP-01 (per host). This
          section is the DNS-01 emitter configuration (credential + hub zone, owned by AcmeHubSettings). */}
      <AcmeHubSettings appSettings={appSettings} split={split} lead={
        <div data-testid="dns01-state" className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${dns01 ? 'border-success-border bg-success-bg text-success' : 'border-warning-border bg-warning-bg text-warning'}`}>
          {dns01 ? <CheckCircleIcon className="h-5 w-5 shrink-0" /> : <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />}
          <span>
            {t(dns01 ? 'settings:acmeSection.dns01Ok' : 'settings:acmeSection.dns01Missing')}
            {acmeStatus?.certModes && ` ${t('settings:acmeSection.dns01Counts', { dns: acmeStatus.certModes.DNS_WILDCARD, http: acmeStatus.certModes.HTTP_PER_HOST })}`}
          </span>
        </div>
      } />

      <SettingsSection title={t('settings:acmeSection.propagationTitle')} help={t('settings:acmeSection.propagationHelp')} testId="acme-propagation">
        <FormGrid>
          <FormRow id="acme-dns-delay" label={t('settings:acmeSection.delayLabel')}>
            <input id="acme-dns-delay" type="number" value={dnsDelayBeforeCheck} min="0" max="300" className={`${INPUT_CLASS_FORM} max-w-[8rem]`}
              onChange={(e) => setEditingField(setDnsDelayBeforeCheck)(parseInt(e.target.value) || 0)} />
          </FormRow>
          <FormRow id="acme-dns-resolvers" label={t('settings:acmeSection.resolversLabel')}>
            <input id="acme-dns-resolvers" type="text" value={dnsResolvers} placeholder="8.8.8.8:53, 1.1.1.1:53" className={INPUT_CLASS_FORM}
              onChange={(e) => setEditingField(setDnsResolvers)(e.target.value)} />
          </FormRow>
        </FormGrid>
        <SaveBar dirty={dnsSettingsEditing} pending={updateDnsSettingsMutation.isPending} onSave={handleSaveDnsSettings} onReset={resetPropagation} />
      </SettingsSection>

      <AcmeServerSelector current={appSettings?.acmeServer} />
    </SettingsStack>
  );
}
