// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import { useWafStatus } from '../../hooks/useWafStatus';
import WafStatusBadge from './WafStatusBadge';
import WafConfigGrid from './WafConfigGrid';
import WafImageCard from '../waf/WafImageCard';
import type { TraefikInstance } from '../../types';

interface WafSummaryTabProps {
  instance: TraefikInstance;
}

/**
 * WAF tab of the instance page (W3): a READ-ONLY summary — runtime status,
 * mode, paranoia level, network — and the door to the dedicated /waf/:id page,
 * which is the single WAF edit surface (actions, mode/level, exclusions, events).
 * No mutation lives here.
 */
export default function WafSummaryTab({ instance }: WafSummaryTabProps) {
  const { t } = useTranslation(['containers', 'waf']);
  const statusQuery = useWafStatus(instance.id, instance.wafEnabled);
  const manageLink = (
    <Link to={`/waf/${instance.id}`}
      className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg transition-colors text-sm font-medium whitespace-nowrap">
      {t('containers:waf.manageOnPage')} <ArrowTopRightOnSquareIcon className="h-4 w-4" />
    </Link>
  );

  if (!instance.wafEnabled) {
    return (
      <div className="bg-surface-secondary rounded-xl border border-border p-8 text-center">
        <ShieldCheckIcon className="h-12 w-12 text-content-muted mx-auto mb-3" />
        <h3 className="text-lg font-medium text-content-primary mb-2">{t('containers:waf.notEnabledTitle')}</h3>
        <p className="text-content-secondary max-w-md mx-auto mb-6">{t('containers:waf.notEnabledText')}</p>
        {manageLink}
      </div>
    );
  }

  return (
    <div className="bg-surface-secondary rounded-xl border border-border overflow-hidden">
      <div className="p-6 border-b border-border/50 flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-warning-bg">
            <ShieldCheckIcon className="h-7 w-7 text-amber-400" />
          </div>
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h3 className="text-lg font-semibold text-content-primary">{t('waf:overview.title')}</h3>
              <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={statusQuery.data?.status} />
            </div>
            <p className="text-sm text-content-secondary">
              {instance.wafContainerName
                ? <>{t('containers:waf.container')}: <span className="text-content-primary font-medium">{instance.wafContainerName}</span></>
                : t('containers:waf.statusNotDeployed')}
            </p>
          </div>
        </div>
        {manageLink}
      </div>
      <div className="p-6">
        {/* Read-only grid: no updateSettings → selects disabled, no Save. */}
        <WafConfigGrid instance={instance} network={statusQuery.data?.network} />
        {/* Read-only: the Update action lives on /waf/:id (single WAF edit surface). */}
        <div className="mt-6 pt-6 border-t border-border/50">
          <WafImageCard image={statusQuery.data?.image} isWafDeployed={!!instance.wafContainerName} />
        </div>
      </div>
    </div>
  );
}
