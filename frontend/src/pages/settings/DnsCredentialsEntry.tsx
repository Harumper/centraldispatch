// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Settings refonte lot 5 — the entry point to the DNS credentials in Certificates → Emission: how many there
 * are (the first few named), then the sub-page that manages them (list, creation, detail).
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CloudIcon, PlusIcon } from '@heroicons/react/24/outline';
import { ovhApi } from '../../services/api';
import type { OvhCredential } from '../../types/models';
import { DNS_CREDENTIALS_PATH, DNS_CREDENTIAL_NEW_PATH, dnsCredentialPath } from '../../lib/dnsCredentialsPaths';

const SHOWN = 3;

export default function DnsCredentialsEntry() {
  const { t } = useTranslation(['settings']);
  const { data: creds, isError } = useQuery<OvhCredential[]>({ queryKey: ['ovh-credentials'], queryFn: () => ovhApi.getCredentials().then((r) => r.data) });

  return (
    <div className="p-4 rounded-lg bg-surface-tertiary space-y-3" data-testid="cert-dns-credentials">
      <div className="flex flex-wrap items-center gap-2">
        <CloudIcon className="h-5 w-5 text-cyan-400 flex-shrink-0" />
        <h3 className="text-base font-semibold text-content-primary">{t('settings:dnsCredentials.title')}</h3>
        {creds && <span className="text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-300" data-testid="dns-credentials-count">{t('settings:dnsCredentials.count', { count: creds.length })}</span>}
      </div>
      <p className="text-sm text-content-muted">{t('settings:dnsCredentials.help')}</p>
      {isError && <p className="text-sm text-red-400">{t('settings:dnsCredentials.loadFailed')}</p>}
      {creds && creds.length > 0 && (
        <ul className="text-sm space-y-1">
          {creds.slice(0, SHOWN).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 min-w-0">
              <Link to={dnsCredentialPath(c.id)} className="text-primary-400 hover:text-primary-300 [overflow-wrap:anywhere]">{c.name}</Link>
              <span className="text-xs text-content-muted">{c.provider}</span>
              {!c.isActive && <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-300">{t('settings:dnsCredentials.inactive')}</span>}
            </li>
          ))}
          {creds.length > SHOWN && <li className="text-xs text-content-muted">{t('settings:dnsCredentials.more', { count: creds.length - SHOWN })}</li>}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Link to={DNS_CREDENTIALS_PATH} data-testid="dns-credentials-manage" className="px-3 py-1.5 text-sm rounded-lg bg-primary-600 hover:bg-primary-700 text-white transition-colors">
          {t('settings:dnsCredentials.manage')}
        </Link>
        <Link to={DNS_CREDENTIAL_NEW_PATH} data-testid="dns-credentials-add" className="inline-flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-border-secondary text-content-primary hover:bg-surface-secondary transition-colors">
          <PlusIcon className="h-4 w-4" />{t('settings:dnsCredentials.add')}
        </Link>
      </div>
    </div>
  );
}
