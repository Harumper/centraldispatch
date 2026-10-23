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
import DataViewIcon from '../../components/DataView/DataViewIcon';
import { healthClasses } from '../../lib/cardHealth';
import { sameIdentity, wafCardLevel } from '../../lib/wafLook';
import WafBlockedLine from './WafBlockedLine';
import { classifyDispatcherDomains } from '../../lib/wafEligibility';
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
 * Form B — the Dispatcher stays the unit (its container's real state and actions). ONE eligible domain → ONE bar
 * (the Dispatcher with that domain's WAF · MODE · LEVEL); several → a group header WITHOUT the children's columns,
 * a line per eligible domain under it; the blocked ones (TLS ended at the Dispatcher, or the « first domain »
 * conflict, said ahead) as non-editable lines with their reason and a link to their Termination. Only internal
 * Dispatchers come here — the others' domains are in WafImpossibleSection.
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

  // Brique 4: the WAF is set per domain (WAF page › Domains tab); the container follows them — no toggle nor setting here.
  const domains = instance.domains || [];
  const wafDomains = domains.filter((d) => d.wafEnabled).length;
  const status = statusQuery?.data?.status;
  const anyPending = deploy.isPending || redeploy.isPending;
  // Domains' card language: the lateral stripe and the dot from the real state (lib/wafLook → lib/cardHealth)
  const look = healthClasses(wafCardLevel(!!instance.wafEnabled, status, domains, !!statusQuery?.isError));
  const { eligible: editable, blocked } = classifyDispatcherDomains(instance, domains);
  const single = editable.length === 1 ? editable[0] : null;
  // One domain: the DOMAIN is the identity; the Dispatcher's name only when it says something more (client_vip ≠ its domain)
  const title = single ? single.name : instance.name;
  const showDispatcher = !!single && !sameIdentity(instance.name, single.name);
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

  const nameLink = (
    <Link to={`/waf/${instance.id}`} onClick={(e) => { stop(e); e.preventDefault(); void openDetail(); }} className="flex items-center gap-3 text-content-primary font-semibold hover:text-link transition-colors">
      <DataViewIcon icon={ShieldCheckIcon} color={look.iconColor ?? (instance.wafEnabled ? 'text-warning' : undefined)} bg={look.iconBg ?? (instance.wafEnabled ? 'bg-warning-bg' : undefined)} statusDot={look.statusDot} />
      <span className="truncate">{title}</span>
    </Link>
  );
  const statusCell = (
    <div data-col="status">
      {instance.wafEnabled && statusQuery
        ? <div className="flex flex-wrap items-center gap-1.5"><WafStatusBadge isLoading={statusQuery.isLoading} isError={statusQuery.isError} status={status} />
          {instance.wafSuspended && <span className="rounded px-2 py-0.5 text-xs badge-warning border border-warning-border" data-testid="waf-suspended-badge">{t('waf:suspend.badgeShort')}</span>}</div>
        : <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-neutral-bg text-content-secondary">{t('waf:overview.inactive')}</span>}
    </div>
  );
  const routesCell = <div className="text-sm text-content-secondary text-center" data-col="routes">{statusQuery?.data?.routesTotal ?? '—'}</div>;
  // Action per real state + explicit link to the INSTANCE page (the row itself opens the WAF detail)
  const containerActions = (<>
    {actionButton()}
    <Link to={`/containers/${instance.id}`} title={t('waf:overview.openInstance')} aria-label={t('waf:overview.openInstance')}
      className="p-1.5 text-content-secondary hover:text-content-primary rounded-lg hover:bg-surface-tertiary transition-colors">
      <ServerStackIcon className="h-4 w-4" />
    </Link>
  </>);
  const blockedLines = blocked.length > 0 && <ul className="space-y-1.5" data-testid="waf-blocked">{blocked.map(({ domain, block }) => <WafBlockedLine key={domain.id} domain={domain} block={block} />)}</ul>;

  return (
    // Lot D: the card of every list row (DataViewListItem's shell: rounded, bordered, p-5, hover) — the inline editing stays inside
    <div className={`bg-surface-secondary rounded-xl border transition-colors cursor-pointer hover:border-border-secondary ${look.borderColor}`} onClick={() => void openDetail()} data-testid={`waf-row-${instance.id}`} data-shape={single ? 'bar' : 'group'}>
      {single ? (
        // ONE eligible domain: ONE bar — the Dispatcher, that domain's controls, the container's state and actions
        <div className="p-5 space-y-2" onClick={stop}>
          <ul><WafDomainCells grid={WAF_ROW_GRID} domain={single} instanceId={instance.id} eligible suspended={!!instance.wafSuspended} onDirtyChange={(dirty) => markDirty(single.id, dirty)} testId="waf-single-bar" className="items-center"
            lead={<div className="min-w-0" data-col="dispatcher">{nameLink}{showDispatcher && <p className="mt-1 pl-14 text-xs text-content-muted truncate" data-testid="waf-single-dispatcher">{t('waf:overview.dispatcherMeta', { name: instance.name })}</p>}</div>}
            middle={<>{statusCell}{routesCell}</>} actions={containerActions} /></ul>
          {blockedLines}
        </div>
      ) : (<>
        {/* Group header: the container only — no empty WAF · MODE · LEVEL cells (those are the children's columns) */}
        <div className={`${WAF_ROW_GRID} items-center px-5 pt-5 ${domains.length ? 'pb-3' : 'pb-5'}`} data-testid="waf-group-header">
          <div className="col-span-4 min-w-0 flex flex-wrap items-center gap-3">
            {nameLink}
            {wafDomains > 0 && wafDomains < domains.length && (
              <span className="rounded px-2 py-0.5 text-xs badge-warning" data-testid="waf-domain-count" title={t('waf:overview.partialCoverage', { on: wafDomains, total: domains.length })}>{wafDomains}/{domains.length}</span>
            )}
            {domains.length === 0 && <span className="text-xs text-content-muted">{t('waf:overview.noDomains')}</span>}
          </div>
          {statusCell}
          {routesCell}
          <div className="flex justify-end items-center gap-1.5" onClick={stop}>{containerActions}</div>
        </div>
        {domains.length > 0 && (
          <div className="px-5 pb-4 pt-2 border-t border-border/50 space-y-1" onClick={stop}>
            {editable.length > 0 && <ul className="space-y-1">
              {editable.map((d) => <WafDomainCells key={d.id} grid={WAF_ROW_GRID} middle={<><span data-col="status" /><span data-col="routes" /></>} domain={d} instanceId={instance.id} eligible suspended={!!instance.wafSuspended} onDirtyChange={(dirty) => markDirty(d.id, dirty)} />)}
            </ul>}
            {blockedLines}
          </div>
        )}
      </>)}

      {/* Persistent degraded-security banner (502 MASTER_ROUTING_NOT_APPLIED) */}
      {routingError && (
        <div className="px-5 pb-4" onClick={stop}>
          <WafRoutingErrorBanner message={routingError} onRetry={() => redeploy.mutate()} retryPending={redeploy.isPending} />
        </div>
      )}
    </div>
  );
}
