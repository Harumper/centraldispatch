// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ovhApi } from '../../../services/api';
import { DYNHOST_PROVIDERS } from '../dynhostProviders';
import type { DynHostProvider, OvhCredential } from '../../../types/models';
import type { DomainWizardValues } from './types';

interface Props { values: DomainWizardValues; setValues: (fn: (v: DomainWizardValues) => DomainWizardValues) => void }
const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

/** Step 4 (conditional) — DynHost of the new domain, saved AFTER the domain is created. */
export default function StepDynHost({ values, setValues }: Props) {
  const { t } = useTranslation(['domains']);
  const dh = values.dynhost;
  const setDyn = (patch: Partial<DomainWizardValues['dynhost']>) => setValues((v) => ({ ...v, dynhost: { ...v.dynhost, ...patch } }));
  const isOvhApi = dh.provider === 'OVH_API';
  const { data: credentials } = useQuery<OvhCredential[]>({
    queryKey: ['ovh-credentials'],
    queryFn: () => ovhApi.getCredentials().then((res) => res.data),
    enabled: isOvhApi,
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-provider">{t('domains:wizard.dynhost.protocol')}</label>
          <select id="wz-dh-provider" value={dh.provider} onChange={(e) => setDyn({ provider: e.target.value as DynHostProvider })} className={inputClass}>
            {DYNHOST_PROVIDERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-host">{t('domains:wizard.dynhost.hostname')}</label>
          <input id="wz-dh-host" type="text" value={dh.hostname} onChange={(e) => setDyn({ hostname: e.target.value })} placeholder={values.domain.name || 'home.example.com'} className={inputClass} />
        </div>
      </div>

      {isOvhApi ? (
        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-cred">{t('domains:wizard.dynhost.credential')}</label>
          <select id="wz-dh-cred" value={values.options.dnsCredentialId} className={inputClass}
            onChange={(e) => setValues((v) => ({ ...v, options: { ...v.options, dnsCredentialId: e.target.value } }))}>
            <option value="">{t('domains:wizard.dynhost.selectCredential')}</option>
            {credentials?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.endpoint})</option>)}
          </select>
          <p className="text-xs text-content-muted mt-1">{t('domains:wizard.dynhost.credentialHelp')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-user">{t('domains:wizard.dynhost.username')}</label>
            <input id="wz-dh-user" type="text" value={dh.username} onChange={(e) => setDyn({ username: e.target.value })} className={inputClass} autoComplete="off" />
          </div>
          <div>
            <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-pass">{t('domains:wizard.dynhost.password')}</label>
            <input id="wz-dh-pass" type="password" value={values.dynhostPassword} onChange={(e) => setValues((v) => ({ ...v, dynhostPassword: e.target.value }))} className={inputClass} autoComplete="new-password" />
            <p className="text-xs text-content-muted mt-1">{t('domains:wizard.dynhost.passwordNotSaved')}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-dh-interval">{t('domains:wizard.dynhost.interval')}</label>
          <input id="wz-dh-interval" type="number" min="60" value={dh.checkInterval} onChange={(e) => setDyn({ checkInterval: e.target.value })} className={inputClass} />
        </div>
        <label className="flex items-center gap-2 cursor-pointer pb-3">
          <input type="checkbox" checked={dh.enabled} onChange={(e) => setDyn({ enabled: e.target.checked })} className="rounded bg-surface-tertiary border-border-secondary text-primary-500" />
          <span className="text-sm text-content-secondary">{t('domains:wizard.dynhost.enabled')}</span>
        </label>
      </div>
    </div>
  );
}
