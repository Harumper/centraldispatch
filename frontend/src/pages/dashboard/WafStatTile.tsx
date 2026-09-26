/**
 * C2 — WAF counter on the dashboard: dispatchers protected by a RUNNING WAF,
 * with the breakdown (to deploy / degraded / inactive) as a hint. Links to /waf.
 * Same classification as the /waf overview banner (useWafSummary).
 */
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import StatCard from './StatCard';
import { useWafSummary } from '../../hooks/useWafSummary';

export default function WafStatTile() {
  const { t } = useTranslation(['dashboard']);
  const { dispatchers, counts } = useWafSummary();
  const total = dispatchers.length;
  const parts: string[] = [];
  if (counts.toDeploy > 0) parts.push(t('dashboard:stats.wafToDeploy', { count: counts.toDeploy }));
  if (counts.inactive > 0) parts.push(t('dashboard:stats.wafInactive', { count: counts.inactive }));
  const hint = (
    <span data-testid="waf-hint">
      {t('dashboard:stats.wafProtected', { running: counts.running, total })}
      {counts.degraded > 0 && <span className="text-red-400"> · {t('dashboard:stats.wafDegraded', { count: counts.degraded })}</span>}
      {parts.length > 0 && <span> · {parts.join(' · ')}</span>}
    </span>
  );
  return (
    <StatCard title={t('dashboard:stats.waf')} value={counts.running} icon={ShieldCheckIcon}
      color={counts.degraded > 0 ? 'red' : 'amber'} link="/waf" hint={hint} />
  );
}
