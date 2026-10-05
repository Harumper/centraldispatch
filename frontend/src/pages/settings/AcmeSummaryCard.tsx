// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { AcmeStatus } from '../../hooks/useAcmeStatus';

/** Read-only recap of how certificates are issued (settings page). */
export default function AcmeSummaryCard({ status }: { status?: AcmeStatus }) {
  const { t } = useTranslation(['settings']);
  if (!status) return null;
  // A4: the challenge is per domain; the recap shows the DNS-01 emitter state and the mode split.
  const modes = status.certModes;
  const rows: Array<[string, string]> = [
    [t('settings:acmeSummary.dns01'), status.dns01Configured ? t('settings:acmeSummary.configured') : t('settings:acmeSummary.notConfigured')],
    [t('settings:acmeSummary.domainsByMode'), modes ? t('settings:acmeSummary.modeSplit', { dns: modes.DNS_WILDCARD, http: modes.HTTP_PER_HOST }) : '—'],
    [t('settings:acmeSummary.accountEmail'), status.email || '—'],
    [t('settings:acmeSummary.emissionCredential'), status.credentialName ? `${status.credentialName} · ${status.credentialEndpoint}` : t('settings:acmeSummary.notSelected')],
    [t('settings:acmeSummary.hubZone'), status.acmeDelegationZone || t('settings:acmeSummary.notConfigured')],
  ];
  return (
    <dl className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4" data-testid="acme-summary">
      {rows.map(([label, value]) => (
        <div key={label} className="bg-surface-tertiary rounded-lg p-3">
          <dt className="text-xs text-content-muted mb-1">{label}</dt>
          <dd className="text-sm text-content-primary font-mono truncate" title={value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
