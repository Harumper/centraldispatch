// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ACME directory (Production / Staging / custom CA). Staging = Let's Encrypt's test CA:
 * certificates are NOT trusted by browsers and, because the DNS-01 resolver shares the
 * setting, every production certificate is re-issued against staging while it is active.
 * Changing the server changes traefik.yml (caServer) → the B4 banner asks to recreate the Master.
 * Settings socle: its own SettingsSection + SaveBar (same payload, same custom-URL guard).
 */
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation, Trans } from 'react-i18next';
import toast from 'react-hot-toast';
import { ExclamationTriangleIcon, BeakerIcon } from '@heroicons/react/24/outline';
import { settingsApi } from '../../services/api';
import { getApiErrorMessage } from '../../lib/apiError';
import { INPUT_CLASS_FORM } from '../../lib/ui';
import SettingsSection from '../../components/settings/SettingsSection';
import FormGrid, { FormRow } from '../../components/settings/FormGrid';
import SaveBar from '../../components/settings/SaveBar';
import { ACME_PRODUCTION, ACME_STAGING, acmeServerPreset, isStagingServer, type AcmeServerPreset } from '../../lib/acmeServer';


export function StagingBadge({ active }: { active: boolean }) {
  useTranslation(['settings']); // re-render on language change (Trans below)
  if (!active) return null;
  return (
    <div role="status" data-testid="staging-badge" className="flex items-center gap-2 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning">
      <BeakerIcon className="h-5 w-5 shrink-0" />
      <span><Trans i18nKey="settings:acmeServer.stagingBadge" components={{ strong: <strong /> }} /></span>
    </div>
  );
}

export default function AcmeServerSelector({ current }: { current: string | null | undefined }) {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const saved = current || ACME_PRODUCTION;
  const [preset, setPreset] = useState<AcmeServerPreset>(acmeServerPreset(saved));
  const [custom, setCustom] = useState(acmeServerPreset(saved) === 'custom' ? saved : '');
  useEffect(() => { setPreset(acmeServerPreset(saved)); setCustom(acmeServerPreset(saved) === 'custom' ? saved : ''); }, [saved]);

  const value = preset === 'production' ? ACME_PRODUCTION : preset === 'staging' ? ACME_STAGING : custom.trim();
  const changed = value !== saved;
  const save = useMutation({
    mutationFn: () => settingsApi.updateSettings({ acmeServer: value }),
    onSuccess: () => {
      toast.success(t('settings:acmeServer.saved'));
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['acme-status'] });
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, t('settings:acmeServer.saveFailed'))),
  });

  const reset = () => { setPreset(acmeServerPreset(saved)); setCustom(acmeServerPreset(saved) === 'custom' ? saved : ''); };

  return (
    <SettingsSection title={t('settings:acmeServer.title')} testId="acme-server-section">
      <FormGrid>
        <FormRow id="acme-server" label={t('settings:acmeServer.label')}
          hint={<>{t('settings:acmeServer.current')} <span className="font-mono [overflow-wrap:anywhere]" title={saved}>{saved}</span></>}>
          <select id="acme-server" value={preset} onChange={(e) => setPreset(e.target.value as AcmeServerPreset)} className={INPUT_CLASS_FORM}>
            <option value="production">{t('settings:acmeServer.optionProduction')}</option>
            <option value="staging">{t('settings:acmeServer.optionStaging')}</option>
            <option value="custom">{t('settings:acmeServer.optionCustom')}</option>
          </select>
          {preset === 'custom' && (
            <input type="url" aria-label={t('settings:acmeServer.customUrlAria')} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="https://ca.example.com/acme/directory" className={INPUT_CLASS_FORM} />
          )}
        </FormRow>
      </FormGrid>
      {isStagingServer(value) && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning">
          <ExclamationTriangleIcon className="h-5 w-5 shrink-0" />
          <span><Trans i18nKey="settings:acmeServer.stagingWarning" components={{ strong: <strong /> }} /></span>
        </div>
      )}
      <SaveBar dirty={changed} pending={save.isPending} disabled={preset === 'custom' && !/^https?:\/\//.test(custom.trim())} onSave={() => save.mutate()} onReset={reset} />
    </SettingsSection>
  );
}
