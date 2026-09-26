/**
 * Split-DNS S5: dashboard tile for the internal DNS (Technitium), rendered ONLY
 * when at least one domain is resolved locally (localZone, S2) — no noise for
 * deployments without split-DNS. Shows Technitium health (S4's getStatus), the
 * number of local zones and the S4 monitoring summary with the alerting domains.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BoltIcon } from '@heroicons/react/24/outline';
import type { AxiosResponse } from 'axios';
import { dnsApi, domainApi } from '../../services/api';
import type { Domain, LocalCheckStatus } from '../../types/models';

const ALERTS: ReadonlySet<LocalCheckStatus> = new Set<LocalCheckStatus>(['TXT_MISSING', 'CASCADE_LEAK', 'DNS_DOWN']);

interface DnsStatus { online: boolean; error?: string }

export default function LocalDnsTile() {
  const { t } = useTranslation(['dashboard', 'domains']);
  const { data: domains } = useQuery<Domain[]>({
    queryKey: ['domains'],
    queryFn: () => domainApi.getDomains().then((r: AxiosResponse) => r.data),
  });
  const local = (domains ?? []).filter(d => d.localZone);
  const { data: status } = useQuery<DnsStatus>({
    queryKey: ['dns-status'],
    queryFn: () => dnsApi.status().then((r: AxiosResponse) => r.data),
    enabled: local.length > 0,
    refetchInterval: 60_000,
  });
  if (local.length === 0) return null;

  const ok = local.filter(d => d.localCheckStatus === 'OK').length;
  const alerts = local.filter(d => d.localCheckStatus && ALERTS.has(d.localCheckStatus));
  const unchecked = local.filter(d => !d.localCheckStatus).length;
  const online = status?.online;
  const healthCls = online === undefined ? 'bg-surface-tertiary text-content-secondary' : online ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300';
  const healthLabel = online === undefined ? t('dashboard:localDns.checking') : online ? t('dashboard:localDns.online') : t('dashboard:localDns.unreachable');

  return (
    <section aria-label={t('dashboard:localDns.title')} className="bg-surface-secondary rounded-xl p-6 border border-border mb-8">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-purple-500/20 rounded-lg"><BoltIcon className="h-5 w-5 text-purple-400" /></div>
          <h2 className="text-lg font-semibold text-content-primary">{t('dashboard:localDns.title')}</h2>
          <span className={`text-xs px-2 py-0.5 rounded ${healthCls}`} title={status?.error}>{healthLabel}</span>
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
