// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import type { UseMutationResult } from '@tanstack/react-query';
import { ShieldCheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { WafStatusData } from '../../hooks/useWafStatus';

interface WafActionButtonsProps {
  isWafDeployed: boolean;
  runtimeStatus?: WafStatusData['status'];
  deploy: Pick<UseMutationResult<unknown, unknown, void>, 'mutate' | 'isPending'>;
  redeploy: Pick<UseMutationResult<unknown, unknown, void>, 'mutate' | 'isPending'>;
}

/**
 * Deploy / Redeploy buttons for one dispatcher's WAF, owned by the
 * /waf/:id page header (W2). Pure
 * presentational: the mutations come from ONE useWafActions instance held by
 * the caller, which also renders the routing-error banner.
 */
/**
 * No « Remove » here: removing the WAF is the WAF page's Danger zone (lot C, POST /waf/remove — every domain off, the
 * reconcile removes the container); suspending it is its header action (lot A). The old /waf/undeploy route is gone.
 */
export default function WafActionButtons({ isWafDeployed, runtimeStatus, deploy, redeploy }: WafActionButtonsProps) {
  const { t } = useTranslation(['containers', 'waf']);
  const needsRedeploy = runtimeStatus === 'STOPPED' || runtimeStatus === 'NOT_FOUND';
  return (
    <div className="flex items-center gap-2">
      {isWafDeployed && needsRedeploy && (
        <button onClick={() => redeploy.mutate()} disabled={redeploy.isPending}
          className="flex items-center gap-2 px-3 py-2 btn-warning rounded-lg transition-colors disabled:opacity-50">
          <ArrowPathIcon className={`h-4 w-4 ${redeploy.isPending ? 'animate-spin' : ''}`} />
          <span className="text-sm font-medium">{t('containers:redeploy')}</span>
        </button>
      )}
      {!isWafDeployed && (
        <button onClick={() => deploy.mutate()} disabled={deploy.isPending}
          className="flex items-center gap-2 px-3 py-2 btn-warning rounded-lg transition-colors disabled:opacity-50">
          <ShieldCheckIcon className="h-4 w-4" />
          <span className="text-sm font-medium">{deploy.isPending ? t('waf:overview.actionDeploying') : t('containers:waf.deployWaf')}</span>
        </button>
      )}
    </div>
  );
}
