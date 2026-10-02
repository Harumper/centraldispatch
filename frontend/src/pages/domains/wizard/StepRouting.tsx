// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { WwwRedirect } from '../../../types/models';
import type { DomainWizardValues } from './types';

interface Props { values: DomainWizardValues; setValues: (fn: (v: DomainWizardValues) => DomainWizardValues) => void }
const inputClass = 'w-full px-4 py-2.5 bg-surface-tertiary border border-border-secondary rounded-lg text-content-primary focus:outline-none focus:ring-2 focus:ring-primary-500/50 focus:border-primary-500';

export default function StepRouting({ values, setValues }: Props) {
  const { t } = useTranslation(['domains']);
  const d = values.domain;
  const name = d.name || 'domain.com';
  const setDomain = (patch: Partial<DomainWizardValues['domain']>) => setValues((v) => ({ ...v, domain: { ...v.domain, ...patch } }));

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-www">{t('domains:general.wwwRedirect')}</label>
        <select id="wz-www" value={d.wwwRedirect} onChange={(e) => setDomain({ wwwRedirect: e.target.value as WwwRedirect })} className={inputClass}>
          <option value="NONE">None</option>
          <option value="APEX_TO_WWW">{name} → www.{name}</option>
          <option value="WWW_TO_APEX">www.{name} → {name}</option>
        </select>
      </div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={d.forceHttps} onChange={(e) => setDomain({ forceHttps: e.target.checked })} className="rounded bg-surface-tertiary border-border-secondary text-primary-500" />
        <span className="text-sm text-content-secondary">{t('domains:wizard.forceHttps')}</span>
      </label>
      <div>
        <label className="block text-sm text-content-secondary mb-1" htmlFor="wz-wildcards">{t('domains:wizard.wildcardSans')}</label>
        <input id="wz-wildcards" type="text" value={d.wildcardSans.join(', ')} placeholder={`*.api.${name}, *.lab.${name}`} className={inputClass}
          onChange={(e) => setDomain({ wildcardSans: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
        <p className="text-xs text-content-muted mt-1">{t('domains:wizard.wildcardSansHelp')}</p>
      </div>
    </div>
  );
}
