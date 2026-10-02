// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircleIcon, XCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { TraefikInstance } from '../../../types/models';
import type { DomainWizardValues } from './types';
import { challengeStatus } from './types';
import { isLocalDomainName } from './localDomain';

export type StepResult = 'skipped' | 'ok' | 'failed';
export interface CreationOutcome { domainId: string; localDns: StepResult; dynhost: StepResult; dynhostError?: string }

interface Props { values: DomainWizardValues; instances: TraefikInstance[] | undefined; hubZone: string | null | undefined; outcome: CreationOutcome | null; localSuffixes?: string[] }

export default function StepSummary({ values, instances, hubZone, outcome, localSuffixes }: Props) {
  const { t } = useTranslation(['domains', 'common']);
  const d = values.domain;
  const local = isLocalDomainName(d.name, localSuffixes);
  const status = challengeStatus(values.challenge);
  const instance = instances?.find((i) => i.id === d.traefikId);
  const yes = t('common:yes'); const no = t('common:no');

  const perHost = d.certMode === 'HTTP_PER_HOST';
  const challengeLine = local ? t('domains:wizard.summary.challengeLocal')
    : perHost ? t('domains:wizard.summary.challengeHttp')
    : status === 'delegated' ? t('domains:wizard.summary.challengeDelegated')
    : status === 'managed' ? t('domains:wizard.summary.challengeManaged')
    : status === 'no-hub' || !hubZone ? t('domains:wizard.summary.challengeNoHub')
    : t('domains:wizard.summary.challengeUnverified');
  const challengeWarns = !local && !perHost && !['delegated', 'managed'].includes(status);

  const rows: Array<[string, string]> = [
    [t('domains:wizard.summary.domain'), d.name.trim().toLowerCase()],
    [t('domains:wizard.summary.instance'), instance ? `${instance.name} (${instance.role})` : '—'],
    [t('domains:wizard.summary.certificate'), local ? `${d.certificateType} — ${t('domains:wizard.summary.localNoPublicCert')}` : d.certificateType],
    [t('domains:wizard.summary.certMode'), t(`domains:certMode.${d.certMode}.name`)],
    [t('domains:general.wwwRedirect'), d.wwwRedirect],
    [t('domains:wizard.forceHttps'), d.forceHttps ? yes : no],
    [t('domains:wizard.wildcardSans'), d.wildcardSans.length ? d.wildcardSans.join(', ') : t('common:none')],
    [t('domains:wizard.summary.localDns'), values.options.setupLocalDns ? yes : no],
    [t('domains:wizard.summary.dynhost'), values.options.wantDynHost ? `${values.dynhost.provider} · ${values.dynhost.hostname || d.name}` : no],
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {rows.map(([k, v]) => (
          <div key={k} className="p-3 bg-surface-tertiary rounded-lg"><dt className="text-xs text-content-muted mb-1">{k}</dt><dd className="text-sm text-content-primary font-mono break-all">{v}</dd></div>
        ))}
      </dl>
      <div role={challengeWarns ? 'alert' : undefined} className={`p-3 rounded-lg text-sm flex items-start gap-2 ${challengeWarns ? 'bg-amber-500/10 border border-amber-500/30 text-amber-200' : 'bg-green-500/10 border border-green-500/30 text-green-300'}`}>
        {challengeWarns ? <ExclamationTriangleIcon className="h-5 w-5 shrink-0" /> : <CheckCircleIcon className="h-5 w-5 shrink-0" />}
        <span>{challengeLine}</span>
      </div>

      {outcome && (
        <div className="p-4 rounded-lg bg-surface-tertiary space-y-2" data-testid="creation-outcome">
          <p className="flex items-center gap-2 text-sm text-green-300"><CheckCircleIcon className="h-5 w-5" />{t('domains:wizard.summary.outcomeDomainOk')}</p>
          {outcome.localDns === 'failed' && <p className="flex items-center gap-2 text-sm text-red-300"><XCircleIcon className="h-5 w-5" />{t('domains:wizard.summary.outcomeLocalDnsFailed')}</p>}
          {outcome.dynhost === 'failed' && (
            <p className="flex items-center gap-2 text-sm text-red-300"><XCircleIcon className="h-5 w-5" />{t('domains:wizard.summary.outcomeDynhostFailed', { reason: outcome.dynhostError || '' })}</p>
          )}
          <Link to={`/domains/${outcome.domainId}`} className="inline-block text-sm text-primary-400 hover:text-primary-300 underline">{t('domains:wizard.summary.openDomain')}</Link>
        </div>
      )}
    </div>
  );
}
