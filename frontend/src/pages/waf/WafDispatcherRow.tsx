// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ServerStackIcon, ShieldCheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { UseQueryResult } from '@tanstack/react-query';
import WafStatusBadge from '../containers/WafStatusBadge';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import { useWafActions } from '../../hooks/useWafActions';
import type { WafStatusData } from '../../hooks/useWafStatus';
import type { TraefikInstance } from '../../types';

interface WafDispatcherRowProps {
  instance: TraefikInstance;
  statusQuery?: UseQueryResult<WafStatusData>;
}

const BTN_CLS = 'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50';

/**
 * One dispatcher row of the /waf overview. The WAF is per-dispatcher: domains
 * are indented sub-rows WITHOUT their own toggle. C5 wires the actions:
 * toggle = intent only (D2, no auto-deploy), then an explicit action button
 * per REAL state; the 502 route-not-flipped shows as a persistent banner.
 * U1: like every other list, the ROW opens the entity (/waf/:id); the inline
 * controls (toggle, selects, action buttons, banner) stop propagation so using
 * them never navigates. The instance page stays reachable via an explicit icon.
 */
export default function WafDispatcherRow({ instance, statusQuery }: WafDispatcherRowProps) {
  const { t } = useTranslation(['waf', 'containers']);
  const navigate = useNavigate();
  const openDetail = () => navigate(`/waf/${instance.id}`);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const { deploy, redeploy, routingError } = useWafActions(instance.id);

  // Brique 4: the WAF is set per domain (WAF page › Domains tab); the container follows them — no toggle nor setting here.
  const domains = instance.domains || [];
  const wafDomains = domains.filter((d) => d.wafEnabled).length;
  const status = statusQuery?.data?.status;
  const anyPending = deploy.isPending || redeploy.isPending;

  const actionButton = () => {
    if (!instance.wafEnabled || !statusQuery || statusQuery.isLoading) return null;
    if (status === 'NOT_DEPLOYED') {
      return (
        <button onClick={() => deploy.mutate()} disabled={anyPending} className={`${BTN_CLS} bg-amber-600 hover:bg-amber-700 text-white`}>
          <ShieldCheckIcon className={`h-3.5 w-3.5 ${deploy.isPending ? 'animate-pulse' : ''}`} />
          {deploy.isPending ? t('waf:overview.actionDeploying') : t('waf:overview.actionDeploy')}
        </button>
      );
    }
    if (status === 'STOPPED' || status === 'NOT_FOUND') {
      return (
        <button onClick={() => redeploy.mutate()} disabled={anyPending} className={`${BTN_CLS} bg-amber-600 hover:bg-amber-700 text-white`}>
          <ArrowPathIcon className={`h-3.5 w-3.5 ${redeploy.isPending ? 'animate-spin' : ''}`} />
          {t('containers:redeploy')}
        </button>
      );
    }
    return null; // RUNNING: nothing to do here — the container goes with its last WAF domain
  };

  return (
    <div className="border-b border-border/50 last:border-b-0 hover:bg-surface-tertiary/40 transition-colors cursor-pointer" onClick={openDetail} data-testid={`waf-row-${instance.id}`}>
      <div className="grid grid-cols-[minmax(0,2fr)_80px_110px_130px_150px_60px_130px] gap-3 items-start px-5 py-4">
        {/* Dispatcher + domain sub-rows — the name is a real link (keyboard access) to the same WAF detail */}
        <div className="min-w-0">
          <Link to={`/waf/${instance.id}`} onClick={stop} className="flex items-center gap-2 text-content-primary font-medium hover:text-link transition-colors">
            <ShieldCheckIcon className="h-4 w-4 text-content-secondary flex-shrink-0" />
            <span className="truncate">{instance.name}</span>
          </Link>
          {domains.length > 0 ? (
            <div className="mt-1.5 space-y-1">
              {domains.map(d => (
                <div key={d.id} className="flex items-center gap-1.5 pl-6 text-sm text-cyan-400 font-mono">
                  <GlobeAltIcon className="h-3.5 w-3.5 flex-shrink-0 text-content-muted" />
                  <span className="truncate">{d.name}</span>
                  {d.wafEnabled && <span className={`ml-1 rounded px-1.5 text-[0.65rem] font-sans ${d.wafMode === 'BLOCK' ? 'badge-danger' : 'badge-warning'}`}>{d.wafMode === 'BLOCK' ? t('waf:overview.modeBlock') : t('waf:overview.modeDetect')} · {d.wafLevel}</span>}
                </div>
              ))}
            </div>
          ) : (
            <p className="pl-6 mt-1 text-xs text-content-muted">{t('waf:overview.noDomains')}</p>
          )}
        </div>

        {/* Brique 4: how many of its domains have their WAF on (set in the Domains tab of the WAF page) */}
        <div className="flex justify-center pt-1" data-testid="waf-domain-count">
          <span className={`rounded px-2 py-0.5 text-xs ${wafDomains ? 'badge-warning' : 'badge-neutral'}`}>{wafDomains}/{domains.length}</span>
        </div>
        <div className="pt-1 col-span-2 text-xs text-content-muted">{t('waf:overview.perDomain')}</div>

        {/* Real runtime state */}
        <div className="pt-0.5">
          {instance.wafEnabled && statusQuery ? (
            <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={status} />
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-bg text-content-secondary">
              {t('waf:overview.inactive')}
            </span>
          )}
        </div>

        {/* Routes */}
        <div className="pt-1 text-sm text-content-secondary text-center">
          {statusQuery?.data?.routesTotal ?? '—'}
        </div>

        {/* Action per real state + explicit link to the INSTANCE page (the row itself opens the WAF detail) */}
        <div className="pt-0.5 flex justify-end items-start gap-1.5" onClick={stop}>
          {actionButton()}
          <Link to={`/containers/${instance.id}`} title={t('waf:overview.openInstance')} aria-label={t('waf:overview.openInstance')}
            className="p-1.5 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary transition-colors">
            <ServerStackIcon className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Persistent degraded-security banner (502 MASTER_ROUTING_NOT_APPLIED) */}
      {routingError && (
        <div className="px-5 pb-4" onClick={stop}>
          <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
        </div>
      )}
    </div>
  );
}
