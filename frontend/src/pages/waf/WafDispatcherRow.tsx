// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ServerStackIcon, ShieldCheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import type { UseQueryResult } from '@tanstack/react-query';
import WafStatusBadge from '../containers/WafStatusBadge';
import WafRoutingErrorBanner from '../../components/waf/WafRoutingErrorBanner';
import { useWafActions } from '../../hooks/useWafActions';
import { useConfirm } from '../../hooks/useConfirm';
import WafDomainCells from './WafDomainCells';
import DataViewIcon, { type StatusDotColor } from '../../components/DataView/DataViewIcon';
import type { WafStatusData } from '../../hooks/useWafStatus';
import type { TraefikInstance } from '../../types';

interface WafDispatcherRowProps {
  instance: TraefikInstance;
  statusQuery?: UseQueryResult<WafStatusData>;
  /** Unsaved quick-control edits in this Dispatcher's domain lines (the page warns before leaving). */
  onDirtyChange?: (instanceId: string, dirty: boolean) => void;
}
/**
 * Shared by the overview header, the Dispatcher row and each domain line (WafDomainCells), so every control falls under
 * its header: DISPATCHER · WAF · MODE · LEVEL · STATUS · ROUTES · ACTIONS — the pre-brique-4 template
 * (minmax(0,2fr) 80 110 130 150 60 130 px) in rem.
 */
export const WAF_ROW_GRID = 'grid grid-cols-[minmax(0,2fr)_5rem_6.875rem_8.125rem_9.375rem_3.75rem_8.125rem] gap-3';

const BTN_CLS = 'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors disabled:opacity-50';

/** Lot D — the list rows' look (DataViewListItem): an accent border and a status dot from the REAL runtime state. */
function rowLook(on: boolean, status: WafStatusData['status'] | undefined): { border: string; dot: StatusDotColor | null } {
  if (!on) return { border: 'border-border', dot: null };
  if (status === 'RUNNING') return { border: 'border-success-border', dot: 'green' };
  if (status === 'STOPPED' || status === 'NOT_FOUND') return { border: 'border-danger-border', dot: 'red' };
  if (status === 'NOT_DEPLOYED') return { border: 'border-warning-border', dot: 'yellow' };
  return { border: 'border-border', dot: null };
}

/**
 * One dispatcher row of the /waf overview. The WAF is per-dispatcher: domains
 * are indented sub-rows WITHOUT their own toggle. C5 wires the actions:
 * toggle = intent only (D2, no auto-deploy), then an explicit action button
 * per REAL state; the 502 route-not-flipped shows as a persistent banner.
 * U1: like every other list, the ROW opens the entity (/waf/:id); the inline
 * controls (toggle, selects, action buttons, banner) stop propagation so using
 * them never navigates. The instance page stays reachable via an explicit icon.
 * Quick controls: each domain line carries the SAME controls as the Domains tab (WafDomainCells: on/off,
 * mode, level — one Save = one hot reload); exclusions stay in the drill-in. Opening the detail with unsaved
 * edits asks first.
 */
export default function WafDispatcherRow({ instance, statusQuery, onDirtyChange }: WafDispatcherRowProps) {
  const { t } = useTranslation(['waf', 'containers', 'domains']);
  const navigate = useNavigate();
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const { deploy, redeploy, routingError } = useWafActions(instance.id);
  const confirm = useConfirm();
  const [dirtyDomains, setDirtyDomains] = useState<Set<string>>(new Set());
  const markDirty = useCallback((id: string, dirty: boolean) => setDirtyDomains((prev) => {
    if (prev.has(id) === dirty) return prev;
    const next = new Set(prev); if (dirty) next.add(id); else next.delete(id);
    return next;
  }), []);
  useEffect(() => { onDirtyChange?.(instance.id, dirtyDomains.size > 0); }, [dirtyDomains, instance.id, onDirtyChange]);
  const eligible = instance.role === 'DISPATCHER' && !!instance.parentId; // same guard as the server (setDomainWaf)

  // Brique 4: the WAF is set per domain (WAF page › Domains tab); the container follows them — no toggle nor setting here.
  const domains = instance.domains || [];
  const wafDomains = domains.filter((d) => d.wafEnabled).length;
  const status = statusQuery?.data?.status;
  const anyPending = deploy.isPending || redeploy.isPending;
  const look = rowLook(!!instance.wafEnabled, status);
  const openDetail = async () => {
    if (dirtyDomains.size > 0 && !(await confirm({ title: t('waf:detail.unsavedTitle'), message: t('waf:quick.unsavedText'), confirmLabel: t('waf:detail.unsavedConfirm'), variant: 'warning' }))) return;
    navigate(`/waf/${instance.id}`);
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
    return null; // RUNNING: nothing to do here — the container goes with its last WAF domain
  };

  return (
    // Lot D: the card of every list row (DataViewListItem's shell: rounded, bordered, p-5, hover) — the inline editing stays inside
    <div className={`bg-surface-secondary rounded-xl border transition-colors cursor-pointer hover:border-border-secondary ${look.border}`} onClick={() => void openDetail()} data-testid={`waf-row-${instance.id}`}>
      <div className={`${WAF_ROW_GRID} items-center px-5 pt-5 ${domains.length ? 'pb-2' : 'pb-5'}`}>
        {/* The name is a real link (keyboard access) to the same WAF detail */}
        <div className="min-w-0">
          <Link to={`/waf/${instance.id}`} onClick={(e) => { stop(e); e.preventDefault(); void openDetail(); }} className="flex items-center gap-3 text-content-primary font-semibold hover:text-link transition-colors">
            <DataViewIcon icon={ShieldCheckIcon} color={instance.wafEnabled ? 'text-warning' : undefined} bg={instance.wafEnabled ? 'bg-warning-bg' : undefined} statusDot={look.dot} />
            <span className="truncate">{instance.name}</span>
          </Link>
          {domains.length === 0 && <p className="pl-6 mt-1 text-xs text-content-muted">{t('waf:overview.noDomains')}</p>}
          {domains.length > 0 && !eligible && <p className="pl-6 mt-1 text-xs text-content-secondary" data-testid="waf-overview-ineligible">{t('domains:waf.needsInternalDispatcher')}</p>}
        </div>

        {/* WAF coverage, only when PARTIAL (all → the status says « Running », none → « Inactive »); MODE · LEVEL live on the domain lines */}
        <div className="flex justify-center" data-col="waf">
          {wafDomains > 0 && wafDomains < domains.length && (
            <span className="rounded px-2 py-0.5 text-xs badge-warning" data-testid="waf-domain-count" title={t('waf:overview.partialCoverage', { on: wafDomains, total: domains.length })}>{wafDomains}/{domains.length}</span>
          )}
        </div>
        <div data-col="mode" />
        <div data-col="level" />

        {/* Real runtime state */}
        <div>
          {instance.wafEnabled && statusQuery ? (
            <WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={status} />
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-bg text-content-secondary">
              {t('waf:overview.inactive')}
            </span>
          )}
        </div>

        {/* Routes */}
        <div className="text-sm text-content-secondary text-center">
          {statusQuery?.data?.routesTotal ?? '—'}
        </div>

        {/* Action per real state + explicit link to the INSTANCE page (the row itself opens the WAF detail) */}
        <div className="flex justify-end items-center gap-1.5" onClick={stop}>
          {actionButton()}
          <Link to={`/containers/${instance.id}`} title={t('waf:overview.openInstance')} aria-label={t('waf:overview.openInstance')}
            className="p-1.5 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary transition-colors">
            <ServerStackIcon className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* One line per domain: the quick controls (clicks never open the detail) */}
      {domains.length > 0 && (
        <div className="px-5 pb-5 pt-2 border-t border-border/50" onClick={stop}><ul className="space-y-1">
          {domains.map((d) => <WafDomainCells key={d.id} grid={WAF_ROW_GRID} middle={<><span data-col="status" /><span data-col="routes" /></>} domain={d} instanceId={instance.id} eligible={eligible} onDirtyChange={(dirty) => markDirty(d.id, dirty)} />)}
        </ul></div>
      )}

      {/* Persistent degraded-security banner (502 MASTER_ROUTING_NOT_APPLIED) */}
      {routingError && (
        <div className="px-5 pb-4" onClick={stop}>
          <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
        </div>
      )}
    </div>
  );
}
