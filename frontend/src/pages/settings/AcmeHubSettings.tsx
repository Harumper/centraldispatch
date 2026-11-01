// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation, Trans } from 'react-i18next';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, InformationCircleIcon } from '@heroicons/react/24/outline';
import { noHubAdvice, type EmissionSplit } from '../../lib/emissionSplit';
import { settingsApi, ovhApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import type { OvhCredential, AppSettings } from '../../types/models';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';

/** `lead`: what the page says first in this section (AcmeSection: the DNS-01 state). `split`: the domains' issuance split (lot IA-4a). */
interface AcmeHubSettingsProps { appSettings?: AppSettings; lead?: ReactNode; split?: EmissionSplit }

/**
 * Lot 2 ACME — the EMISSION credential and the hub zone, always shown in
 * DNS mode. This credential's provider variables are injected into the Master and issue
 * every certificate; the hub zone is where the `_acme-challenge` CNAME
 * delegations point. Both are baked into the Master container: a change takes
 * effect only after it is redeployed. Settings socle: its own SettingsSection, FormGrid rows and SaveBar (same payload).
 * Lot IA-4a: the help says the REAL split (hub vs direct issuance, C1 — never « every domain »), a missing hub while
 * domains issue directly is said (B5), and the « redeploy the Master » warning follows the Master's TLS source (B6: with
 * CD's files, CD issues — nothing to redeploy). All computed on the client from the settings and the domain list.
 */
export default function AcmeHubSettings({ appSettings, lead, split }: AcmeHubSettingsProps) {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const [credentialId, setCredentialId] = useState('');
  const [zone, setZone] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!appSettings || dirty) return;
    setCredentialId(appSettings.acmeCredentialId || '');
    setZone(appSettings.acmeDelegationZone || '');
  }, [appSettings, dirty]);

  const { data: credentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
  });
  // Zones of the selected credential, offered as suggestions for the hub zone.
  const { data: zones } = useQuery<string[]>({
    queryKey: ['ovh-credential-zones', credentialId],
    queryFn: () => ovhApi.listDomains(credentialId).then((res) => res.data),
    enabled: !!credentialId,
    retry: false,
  });

  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ acmeCredentialId: credentialId || null, acmeDelegationZone: zone.trim() }),
    onSuccess: (res) => {
      const verification = (res.data as { zoneVerification?: { status: string; reason?: string } }).zoneVerification;
      if (verification?.status === 'unverified') {
        toast(t('settings:acmeHub.savedUnverified', { reason: verification.reason }), { icon: '⚠️', duration: 8000 });
      } else {
        toast.success(t('settings:acmeHub.saved'));
      }
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('settings:acmeHub.saveFailed'))),
  });

  const selected = credentials?.find((c) => c.id === credentialId);
  const files = appSettings?.masterTlsSource === 'CD_FILES';
  const advice = split ? noHubAdvice(split, !!appSettings?.acmeCredentialId, appSettings?.masterTlsSource) : null;
  const changed = credentialId !== (appSettings?.acmeCredentialId || '') || zone.trim() !== (appSettings?.acmeDelegationZone || '');

  const reset = () => { setCredentialId(appSettings?.acmeCredentialId || ''); setZone(appSettings?.acmeDelegationZone || ''); setDirty(false); };

  return (
    <SettingsSection title={t('settings:acmeSection.dns01ModeLabel')} help={t('settings:acmeSection.perDomainHelp')} testId="acme-hub-settings">
      {lead}
      {advice && (
        <div role={advice === 'warn' ? 'alert' : 'status'} data-testid="acme-no-hub" data-level={advice}
          className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${advice === 'warn' ? 'border-warning-border bg-warning-bg text-warning' : 'border-info-border bg-info-bg text-info'}`}>
          {advice === 'warn' ? <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /> : <InformationCircleIcon className="h-5 w-5 shrink-0" />}
          <span>{t(advice === 'warn' ? 'settings:acmeHub.noHubTraefik' : 'settings:acmeHub.noHubFiles', { count: split!.direct })}</span>
        </div>
      )}
      <FormGrid>
        <FormRow id="acme-credential" label={t('settings:acmeHub.emissionLabel')}
          hint={<><span data-testid="acme-hub-split">{split ? t('settings:acmeHub.split', { hub: split.hub, direct: split.direct }) : null}</span>{' '}<Trans i18nKey="settings:acmeHub.emissionHelp" components={{ strong: <strong />, code: <code /> }} /></>}>
          <select id="acme-credential" value={credentialId} className={INPUT_CLASS_FORM}
            onChange={(e) => { setCredentialId(e.target.value); setDirty(true); }}>
            <option value="">{t('settings:acmeHub.selectPlaceholder')}</option>
            {/* L2: any provider can be the hub — its lego variables are injected into the emitter. */}
            {credentials?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.provider === 'CLOUDFLARE' ? 'Cloudflare' : c.endpoint ?? 'ovh-eu'})</option>)}
          </select>
          {(!credentials || credentials.length === 0) && <p className="text-xs text-warning">{t('settings:acmeHub.noCredentials')}</p>}
          <p className="text-xs text-content-muted">
            {selected ? <>{t('settings:acmeHub.current')} <span className="text-content-primary">{selected.name}</span> · {selected.endpoint}</> : t('settings:acmeHub.noneSelected')}
          </p>
        </FormRow>
        <FormRow id="acme-zone" label={t('settings:acmeHub.zoneLabel')} hint={<Trans i18nKey="settings:acmeHub.zoneHelp" shouldUnescape components={{ code: <code /> }} />}>
          <input id="acme-zone" type="text" value={zone} list="acme-zone-suggestions" placeholder="hub.example.com" className={INPUT_CLASS_FORM}
            onChange={(e) => { setZone(e.target.value); setDirty(true); }} disabled={!credentialId} />
          <datalist id="acme-zone-suggestions">{zones?.map((z) => <option key={z} value={z} />)}</datalist>
        </FormRow>
      </FormGrid>

      {changed && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span>
            {files ? t('settings:acmeHub.redeployFiles') : <>{t('settings:acmeHub.redeployWarning')}{' '}
            <Link to="/containers" className="underline">{t('settings:acmeHub.openInstances')}</Link></>}
          </span>
        </div>
      )}
      <SaveBar dirty={changed} pending={save.isPending} disabled={!credentialId} onSave={() => save.mutate()} onReset={reset} />
    </SettingsSection>
  );
}
