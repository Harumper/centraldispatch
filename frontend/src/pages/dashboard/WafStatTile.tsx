// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * C2 — WAF counter on the dashboard: number of dispatchers protected by a RUNNING
 * WAF, same format as the other stat tiles (title + count + icon). Red instead of
 * amber when a WAF is degraded. The breakdown lives on /waf, where the tile links.
 * Same classification as the /waf overview banner (useWafSummary).
 */
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import StatCard from './StatCard';
import { useWafSummary } from '../../hooks/useWafSummary';

export default function WafStatTile() {
  const { t } = useTranslation(['dashboard']);
  const { counts } = useWafSummary();
  return (
    <StatCard title={t('dashboard:stats.waf')} value={counts.running} icon={ShieldCheckIcon}
      color={counts.degraded > 0 ? 'red' : 'amber'} link="/waf" />
  );
}
