import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import { traefikApi } from '../../services/api';
import { useWafStatuses } from '../../hooks/useWafStatus';
import WafDispatcherRow from './WafDispatcherRow';
import WafDrawer from './WafDrawer';
import type { TraefikInstance } from '../../types';
import type { AxiosResponse } from 'axios';

/**
 * /waf — centralized WAF overview: every dispatcher with its domains and REAL
 * runtime state from getWafStatus, grouped per dispatcher (the sidecar
 * protects a whole dispatcher — never a single domain). Row actions (toggle =
 * intent, explicit deploy/undeploy/redeploy, persistent 502 banner) are wired
 * via useWafActions (C5); detail drawer lands in C6, logs in C7.
 */
export default function WafOverview() {
  const { t } = useTranslation('waf');
  const [detailsId, setDetailsId] = useState<string | null>(null);

  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });

  const dispatchers = (instances || [])
    .filter(i => i.role === 'DISPATCHER')
    .sort((a, b) => a.name.localeCompare(b.name));

  // Real state only for WAF-enabled dispatchers — same query as WafSection's
  // badge (shared cache), one call per instance (~10: fine, bulk = post-v1).
  const wafEnabledIds = dispatchers.filter(d => d.wafEnabled).map(d => d.id);
  const statuses = useWafStatuses(wafEnabledIds);

  const counts = { running: 0, degraded: 0, toDeploy: 0, inactive: 0 };
  for (const d of dispatchers) {
    if (!d.wafEnabled) { counts.inactive++; continue; }
    const s = statuses.get(d.id);
    if (s?.data?.status === 'RUNNING') counts.running++;
    else if (s?.data?.status === 'STOPPED' || s?.data?.status === 'NOT_FOUND' || s?.isError) counts.degraded++;
    else counts.toDeploy++; // NOT_DEPLOYED (or still loading): intent recorded, container not up
  }

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Header banner */}
      <div className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 rounded-xl p-5 mb-6">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-amber-500/20">
            <ShieldCheckIcon className="h-8 w-8 text-amber-400" />
          </div>
          <div className="flex-1">
            <h1 className="text-xl font-semibold text-content-primary mb-1">{t('overview.title')}</h1>
            <p className="text-content-secondary text-sm mb-3">{t('overview.subtitle')}</p>
            <div className="flex flex-wrap gap-3 text-xs">
              {([
                ['running', 'bg-green-400'],
                ['degraded', 'bg-orange-400'],
                ['toDeploy', 'bg-amber-400'],
                ['inactive', 'bg-gray-500'],
              ] as const).map(([key, dot]) => (
                <div key={key} className="flex items-center gap-1.5 bg-surface-secondary/60 px-3 py-1.5 rounded-lg">
                  <span className={`w-2 h-2 rounded-full ${dot}`} />
                  <span className="text-content-secondary">
                    {counts[key]} {t(`overview.summary.${key}`, { count: counts[key] })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Dispatcher table */}
      {isLoading ? (
        <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary-500" /></div>
      ) : dispatchers.length === 0 ? (
        <div className="text-center py-16 bg-surface-secondary rounded-xl border border-border">
          <ShieldCheckIcon className="h-14 w-14 text-content-muted mx-auto mb-3" />
          <p className="text-content-secondary">{t('overview.noDispatchers')}</p>
        </div>
      ) : (
        <div className="bg-surface-secondary rounded-xl border border-border overflow-hidden">
          <div className="grid grid-cols-[minmax(0,2fr)_80px_110px_130px_150px_60px_130px] gap-3 px-5 py-3 border-b border-border bg-surface-tertiary/50 text-xs font-medium text-content-muted uppercase tracking-wide">
            <span>{t('overview.columns.dispatcher')}</span>
            <span className="text-center">{t('overview.columns.waf')}</span>
            <span>{t('overview.columns.mode')}</span>
            <span>{t('overview.columns.level')}</span>
            <span>{t('overview.columns.status')}</span>
            <span className="text-center">{t('overview.columns.routes')}</span>
            <span className="text-right">{t('overview.columns.actions')}</span>
          </div>
          {dispatchers.map(d => (
            <WafDispatcherRow key={d.id} instance={d} statusQuery={statuses.get(d.id)}
              onOpenDetails={() => setDetailsId(d.id)} />
          ))}
        </div>
      )}

      {/* Detail drawer — instance resolved live from the query data */}
      {detailsId && (() => {
        const selected = dispatchers.find(d => d.id === detailsId);
        return selected ? <WafDrawer instance={selected} onClose={() => setDetailsId(null)} /> : null;
      })()}
    </div>
  );
}
