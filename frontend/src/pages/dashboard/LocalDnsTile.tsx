// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Split-DNS S5: dashboard tile for the internal DNS (Technitium), rendered ONLY
 * when at least one domain is resolved locally (localZone, S2) — no noise for
 * deployments without split-DNS. Shows Technitium health (S4's getStatus), the
 * number of local zones and the S4 monitoring summary with the alerting domains.
 * Data/arithmetic live in useLocalDnsSummary (shared with Settings › DNS).
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BoltIcon } from '@heroicons/react/24/outline';
import { useLocalDnsSummary } from '../../hooks/useLocalDnsSummary';
import LocalDnsHealthBadge from '../../components/LocalDnsHealthBadge';

export default function LocalDnsTile() {
  const { t } = useTranslation(['dashboard', 'domains']);
  const { local, ok, alerts, unchecked, status } = useLocalDnsSummary();
  if (local.length === 0) return null;

  return (
    <section aria-label={t('dashboard:localDns.title')} className="bg-surface-secondary rounded-xl p-6 border border-border mb-8">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-500/20 rounded-lg"><BoltIcon className="h-5 w-5 text-purple-400" /></div>
          <h2 className="text-lg font-semibold text-content-primary">{t('dashboard:localDns.title')}</h2>
          <LocalDnsHealthBadge status={status} />
        </div>
        <Link to="/domains" className="text-primary-400 hover:text-primary-300 text-sm">{t('dashboard:localDns.viewDomains')}</Link>
      </div>
      <div className="grid grid-cols-3 gap-4 text-center">
        <div><p className="text-2xl font-bold text-content-primary">{local.length}</p><p className="text-xs text-content-secondary">{t('dashboard:localDns.zones')}</p></div>
        <div><p className="text-2xl font-bold text-green-400">{ok}</p><p className="text-xs text-content-secondary">{t('dashboard:localDns.ok')}</p></div>
        <div><p className={`text-2xl font-bold ${alerts.length > 0 ? 'text-red-400' : 'text-content-primary'}`}>{alerts.length}</p><p className="text-xs text-content-secondary">{t('dashboard:localDns.alerts')}</p></div>
      </div>
      {unchecked > 0 && <p className="text-xs text-content-muted mt-3 text-center">{t('dashboard:localDns.unchecked', { count: unchecked })}</p>}
      {alerts.length > 0 && (
        <ul className="mt-4 space-y-1">
          {alerts.map(d => (
            <li key={d.id} className="flex items-center justify-between text-sm">
              <Link to={`/domains/${d.id}`} className="text-content-primary hover:text-primary-300">{d.name}</Link>
              <span className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300">{t(`domains:localCheck.${d.localCheckStatus}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
