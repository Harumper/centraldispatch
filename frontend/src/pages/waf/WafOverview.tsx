// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { useWafSummary } from '../../hooks/useWafSummary';
import WafDispatcherRow, { WAF_ROW_GRID } from './WafDispatcherRow';
import { useUnsavedChanges } from '../../hooks/useUnsavedChanges';
import { DataViewHeader, ListPage } from '../../components/DataView';
import WafImpossibleSection from './WafImpossibleSection';
import { isInternalDispatcher } from '../../lib/wafEligibility';

/**
 * /waf — centralized WAF overview: every dispatcher with its domains and REAL
 * runtime state from getWafStatus, grouped per dispatcher (the sidecar
 * protects a whole dispatcher — never a single domain). Row actions (toggle =
 * intent, explicit deploy/undeploy/redeploy, persistent 502 banner) are wired
 * via useWafActions (C5); the details link opens the dedicated /waf/:id page (W1).
 */
export default function WafOverview() {
  const { t } = useTranslation('waf');
  // C2: instances, per-dispatcher runtime state and the counters come from the
  // hook shared with the dashboard tile (one classification, one cache).
  const { instances, dispatchers, statuses, counts, isLoading } = useWafSummary();
  // Form B: a row per INTERNAL Dispatcher (the WAF's hop); a Dispatcher without a Master has none — its domains are in « WAF impossible »
  const units = dispatchers.filter(isInternalDispatcher);
  // Quick controls: unsaved edits on any domain line → the browser warns before leaving.
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const onDirtyChange = useCallback((id: string, d: boolean) => setDirty((prev) => {
    if (prev.has(id) === d) return prev;
    const next = new Set(prev); if (d) next.add(id); else next.delete(id);
    return next;
  }), []);
  useUnsavedChanges(dirty.size > 0);

  return (
    <ListPage>
      {/* Shared list header (same as the 7 DataView pages); the WAF counters keep their banner below it. */}
      <DataViewHeader title={t('overview.title')} subtitle={t('overview.subtitle')} icon={ShieldCheckIcon} />
      {/* Lot D: theme tokens only (the status dots read in every theme) */}
      <div className="bg-surface-secondary border border-border rounded-xl p-4 mb-6 flex flex-wrap gap-3 text-xs" data-testid="waf-counters">
        {([
          ['running', 'bg-success'],
          ['degraded', 'bg-danger'],
          ['toDeploy', 'bg-warning'],
          ['inactive', 'bg-neutral'],
        ] as const).map(([key, dot]) => (
          <div key={key} className="flex items-center gap-1.5 bg-surface-tertiary/60 px-3 py-1.5 rounded-lg" data-testid={`waf-counter-${key}`}>
            <span className={`w-2 h-2 rounded-full ${dot}`} />
            <span className="text-content-secondary">
              {counts[key]} {t(`overview.summary.${key}`, { count: counts[key] })}
            </span>
          </div>
        ))}
      </div>

      {/* Dispatcher table */}
      {isLoading ? (
        <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>
      ) : units.length === 0 ? (
        <div className="text-center py-16 bg-surface-secondary rounded-xl border border-border">
          <ShieldCheckIcon className="h-14 w-14 text-content-muted mx-auto mb-3" />
          <p className="text-content-secondary">{t('overview.noDispatchers')}</p>
        </div>
      ) : (
        // The 7 columns need ~50rem: narrower, the list scrolls in its own frame (never the page). Lot D: one card per Dispatcher.
        <div className="overflow-x-auto"><div className="min-w-[50rem] space-y-3">
          <div className={`${WAF_ROW_GRID} px-5 text-xs font-medium text-content-muted uppercase tracking-wide`} data-testid="waf-overview-header">
            <span>{t('overview.columns.dispatcher')}</span>
            <span className="text-center">{t('overview.columns.waf')}</span>
            <span>{t('overview.columns.mode')}</span>
            <span>{t('overview.columns.level')}</span>
            <span>{t('overview.columns.status')}</span>
            <span className="text-center">{t('overview.columns.routes')}</span>
            <span className="text-right">{t('overview.columns.actions')}</span>
          </div>
          {units.map(d => (
            <WafDispatcherRow key={d.id} instance={d} statusQuery={statuses.get(d.id)} onDirtyChange={onDirtyChange} />
          ))}
        </div></div>
      )}
      {!isLoading && <WafImpossibleSection instances={instances ?? []} />}
    </ListPage>
  );
}
