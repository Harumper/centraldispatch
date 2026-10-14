// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LockClosedIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { useAcmeStatus } from '../../hooks/useAcmeStatus';
import { isAcmeEmitter } from '../../lib/acmeEmitter';
import { isStagingServer } from '../../lib/acmeServer';
import type { TraefikInstance } from '../../types/models';

/**
 * Lot 2 ACME — read-only reminder on an EMITTER instance (Master / standalone):
 * which challenge and which credential issue its certificates. The settings
 * are global; this card only makes them visible where they apply.
 */
export default function InstanceAcmeCard({ instance }: { instance: TraefikInstance }) {
  const { t } = useTranslation(['containers']);
  const { data: status } = useAcmeStatus();
  if (!isAcmeEmitter(instance)) return null;

  // A4: an emitter may declare both resolvers — DNS-01 (hub credential) for wildcard domains
  // and HTTP-01 for per-host domains. Name each one that applies.
  let text: string;
  if (!status || !status.configured) text = t('containers:acme.notConfigured');
  else {
    const parts: string[] = [];
    if (status.challengeType === 'DNS' && status.credentialName) {
      let dns = t('containers:acme.dns', { credential: status.credentialName, endpoint: status.credentialEndpoint || '?' });
      if (status.acmeDelegationZone) dns += ` · ${t('containers:acme.hubZone', { zone: status.acmeDelegationZone })}`;
      parts.push(dns);
    }
    const perHost = status.certModes?.HTTP_PER_HOST ?? 0;
    if (perHost > 0) parts.push(t('containers:acme.httpPerHost', { count: perHost }));
    text = parts.length > 0 ? parts.join(' + ') : status.challengeType === 'DNS' ? t('containers:acme.notConfigured') : t('containers:acme.http');
    if (isStagingServer(status.server)) text += ` · ${t('containers:acme.staging')}`;
  }

  return (
    <div className="mt-6 p-4 bg-surface-tertiary rounded-lg flex items-center justify-between gap-4" data-testid="instance-acme-card">
      <div className="flex items-center gap-3 min-w-0">
        <LockClosedIcon className="h-5 w-5 text-green-400 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs text-content-muted mb-0.5">{t('containers:acme.title')}</p>
          <p className="text-sm text-content-primary truncate" title={text}>{text}</p>
        </div>
      </div>
      <Link to="/settings/certificates/emission" className="inline-flex items-center gap-1 text-xs text-primary-400 hover:text-primary-300 whitespace-nowrap">
        {t('containers:acme.openSettings')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
      </Link>
    </div>
  );
}
