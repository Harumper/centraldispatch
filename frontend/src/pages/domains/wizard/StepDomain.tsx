// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { BoltIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../../types/models';
import type { DomainWizardValues } from './types';
import { isLocalDomainName } from './localDomain';
import CertModeSelector from '../CertModeSelector';
import IssuanceModeSelector from '../IssuanceModeSelector';
import { isCertModeLocked } from '../../../lib/certMode';
import { useEffect } from 'react';

interface Props {
  values: DomainWizardValues;
  setValues: (fn: (v: DomainWizardValues) => DomainWizardValues) => void;
  instances: TraefikInstance[] | undefined;
  /** AppSettings.dnsLocalSuffixes (S6); defaults to the built-in list while loading. */
  localSuffixes?: string[];
}
const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

export default function StepDomain({ values, setValues, instances, localSuffixes }: Props) {
  const { t } = useTranslation(['domains']);
  const d = values.domain;
  const setDomain = (patch: Partial<DomainWizardValues['domain']>) =>
    setValues((v) => ({ ...v, domain: { ...v.domain, ...patch }, ...(patch.name !== undefined ? { challenge: { result: null, acknowledged: false } } : {}) }));
  const setOptions = (patch: Partial<DomainWizardValues['options']>) => setValues((v) => ({ ...v, options: { ...v.options, ...patch } }));
  const local = isLocalDomainName(d.name, localSuffixes);
  // Lot A4: HTTP-01 impossible for an internally-resolved domain (local suffix, or zone requested below).
  const modeLocked = isCertModeLocked({ localName: local, setupLocalDns: values.options.setupLocalDns });
  useEffect(() => {
    if (modeLocked && d.certMode !== 'DNS_WILDCARD') setDomain({ certMode: 'DNS_WILDCARD' });
  }, [modeLocked]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-name">{t('domains:wizard.name')}</label>
        <input id="wz-name" data-tour="domain-name" type="text" value={d.name} onChange={(e) => setDomain({ name: e.target.value })} placeholder="example.com" className={inputClass} required />
      </div>
      {local && (
        <div role="alert" className="p-4 bg-amber-500/10 border border-amber-500/40 rounded-lg space-y-3">
          <div className="flex items-start gap-2 text-amber-200 text-sm">
            <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-amber-400" />
            <span>{t('domains:wizard.localHint')}</span>
          </div>
          <label className="flex items-start gap-2 cursor-pointer text-sm text-content-secondary">
            <input type="checkbox" checked={!!values.options.localSuffixAcknowledged} onChange={(e) => setOptions({ localSuffixAcknowledged: e.target.checked })}
              className="mt-0.5 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
            <span>{t('domains:wizard.localAck')}</span>
          </label>
        </div>
      )}
      <div>
        <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-desc">{t('domains:general.description')}</label>
        <input id="wz-desc" type="text" value={d.description} onChange={(e) => setDomain({ description: e.target.value })} placeholder={t('domains:general.descriptionPlaceholder')} className={inputClass} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-instance">{t('domains:general.traefikInstance')}</label>
          <select id="wz-instance" data-tour="domain-instance" value={d.traefikId} onChange={(e) => setDomain({ traefikId: e.target.value })} className={inputClass}>
            <option value="">{t('domains:wizard.selectInstance')}</option>
            {instances?.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.role})</option>)}
          </select>
        </div>
      </div>

      <CertModeSelector value={d.certMode} locked={modeLocked} idPrefix="wz-cert-mode" onChange={(certMode) => setDomain({ certMode })} />
      <IssuanceModeSelector domainName={d.name} certMode={d.certMode} locked={modeLocked} value={d.acmeCredentialId} onChange={(acmeCredentialId) => setDomain({ acmeCredentialId })} idPrefix="wz-issuance" />
      <label className="flex items-start gap-3 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg cursor-pointer hover:border-primary-500/50">
        <input type="checkbox" checked={values.options.wantDynHost} onChange={(e) => setOptions({ wantDynHost: e.target.checked })} className="mt-1 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
        <div className="flex-1">
          <div className="text-content-primary font-medium">{t('domains:wizard.wantDynHost')}</div>
          <p className="text-xs text-content-muted mt-1">{t('domains:wizard.wantDynHostHelp')}</p>
        </div>
      </label>
      <label className="flex items-start gap-3 p-4 bg-surface-tertiary/50 border border-border-secondary rounded-lg cursor-pointer hover:border-primary-500/50">
        <input type="checkbox" checked={values.options.setupLocalDns} onChange={(e) => setOptions({ setupLocalDns: e.target.checked })} className="mt-1 rounded bg-surface-tertiary border-border-secondary text-primary-500" />
        <div className="flex-1">
          <div className="flex items-center gap-2 text-content-primary font-medium"><BoltIcon className="h-4 w-4 text-primary-400" />{t('domains:newPage.setupLocalDns', 'Also resolve locally via internal DNS')}</div>
          <p className="text-xs text-content-muted mt-1">{t('domains:newPage.setupLocalDnsHelp', 'Creates a Technitium zone with a wildcard A record pointing to the Traefik instance. Useful for split DNS / local-only domains.')}</p>
        </div>
      </label>
    </div>
  );
}
