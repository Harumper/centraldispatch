// SPDX-License-Identifier: AGPL-3.0-or-later
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { GlobeAltIcon, ServerStackIcon, ShieldCheckIcon, TrashIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { UseQueryResult } from '@tanstack/react-query';
import WafStatusBadge from '../containers/WafStatusBadge';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import { useWafActions } from '../../hooks/useWafActions';
import { useConfirm } from '../../hooks/useConfirm';
import type { WafStatusData } from '../../hooks/useWafStatus';
import type { TraefikInstance, WafMode, WafLevel } from '../../types';

interface WafDispatcherRowProps {
  instance: TraefikInstance;
  statusQuery?: UseQueryResult<WafStatusData>;
}

const SELECT_CLS = 'w-full px-2 py-1 bg-surface-tertiary border border-border-secondary rounded text-xs text-content-primary disabled:opacity-50';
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
  const confirm = useConfirm();
  const navigate = useNavigate();
  const openDetail = () => navigate(`/waf/${instance.id}`);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const { deploy, undeploy, redeploy, updateSettings, routingError } = useWafActions(instance.id);

  const domains = instance.domains || [];
  const status = statusQuery?.data?.status;
  // A container exists (running or not): disabling first requires an explicit
  // undeploy — the toggle never silently removes/starves a live container.
  const hasContainer = instance.wafEnabled && !!status && status !== 'NOT_DEPLOYED';
  const anyPending = deploy.isPending || undeploy.isPending || redeploy.isPending || updateSettings.isPending;

  const handleToggle = () => {
    updateSettings.mutate({ wafEnabled: !instance.wafEnabled });
  };

  const handleUndeploy = async () => {
    if (await confirm({ title: t('waf:overview.undeployConfirmTitle'), message: t('waf:overview.undeployConfirmText'), confirmLabel: t('waf:overview.actionUndeploy'), variant: 'warning' })) {
      undeploy.mutate();
    }
  };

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
    // RUNNING
    return (
      <button onClick={handleUndeploy} disabled={anyPending} className={`${BTN_CLS} bg-red-500/20 text-red-400 hover:bg-red-500/30`}>
        <TrashIcon className={`h-3.5 w-3.5 ${undeploy.isPending ? 'animate-pulse' : ''}`} />
        {t('waf:overview.actionUndeploy')}
      </button>
    );
  };

  return (
    <div className="border-b border-border/50 last:border-b-0 hover:bg-surface-tertiary/40 transition-colors cursor-pointer" onClick={openDetail} data-testid={`waf-row-${instance.id}`}>
      <div className="grid grid-cols-[minmax(0,2fr)_80px_110px_130px_150px_60px_130px] gap-3 items-start px-5 py-4">
        {/* Dispatcher + domain sub-rows — the name is a real link (keyboard access) to the same WAF detail */}
        <div className="min-w-0">
          <Link to={`/waf/${instance.id}`} onClick={stop} className="flex items-center gap-2 text-content-primary font-medium hover:text-primary-400 transition-colors">
            <ShieldCheckIcon className="h-4 w-4 text-content-secondary flex-shrink-0" />
            <span className="truncate">{instance.name}</span>
          </Link>
          {domains.length > 0 ? (
            <div className="mt-1.5 space-y-1">
              {domains.map(d => (
                <div key={d.id} className="flex items-center gap-1.5 pl-6 text-sm text-cyan-400 font-mono">
                  <GlobeAltIcon className="h-3.5 w-3.5 flex-shrink-0 text-content-muted" />
                  <span className="truncate">{d.name}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="pl-6 mt-1 text-xs text-content-muted">{t('waf:overview.noDomains')}</p>
          )}
        </div>

        {/* Toggle — D2: records intent only, never deploys/removes a container */}
        <div className="flex justify-center pt-0.5" onClick={stop} title={hasContainer ? t('waf:overview.toggleBlockedUndeployFirst') : undefined}>
          <label className={`relative inline-flex items-center ${hasContainer || updateSettings.isPending ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
            <input type="checkbox" checked={instance.wafEnabled} disabled={hasContainer || updateSettings.isPending}
              onChange={handleToggle} className="sr-only peer" />
            <div className="w-11 h-6 bg-surface-tertiary rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600" />
          </label>
        </div>

        {/* Mode — inline edit (backend redeploys a live WAF on change) */}
        <div className="pt-0.5" onClick={stop}>
          {instance.wafEnabled ? (
            <select value={instance.wafMode} disabled={anyPending} className={SELECT_CLS}
              onChange={e => updateSettings.mutate({ wafMode: e.target.value as WafMode })}>
              <option value="BLOCK">{t('waf:overview.modeBlock')}</option>
              <option value="DETECT">{t('waf:overview.modeDetect')}</option>
            </select>
          ) : <span className="text-xs text-content-muted">—</span>}
        </div>

        {/* Level — inline edit */}
        <div className="pt-0.5" onClick={stop}>
          {instance.wafEnabled ? (
            <select value={instance.wafLevel} disabled={anyPending} className={SELECT_CLS}
              onChange={e => updateSettings.mutate({ wafLevel: e.target.value as WafLevel })}>
              <option value="LOW">{t('containers:form.wafLevelLow')}</option>
              <option value="MEDIUM">{t('containers:form.wafLevelMedium')}</option>
              <option value="HIGH">{t('containers:form.wafLevelHigh')}</option>
              <option value="PARANOID">{t('containers:form.wafLevelParanoid')}</option>
            </select>
          ) : <span className="text-xs text-content-muted">—</span>}
        </div>

        {/* Real runtime state */}
        <div className="pt-0.5">
          {instance.wafEnabled && statusQuery ? (
            <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={status} />
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-gray-500/20 text-gray-400">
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
