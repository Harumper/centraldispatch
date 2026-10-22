// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * C2 — one place that turns "every dispatcher + its real WAF runtime state" into
 * counters. Shared by the /waf overview banner and the dashboard tile so both
 * can never disagree (same queries, same cache entries, same classification):
 *  running   — wafEnabled and container RUNNING
 *  degraded  — wafEnabled but container STOPPED / NOT_FOUND / status error
 *  toDeploy  — wafEnabled, container NOT_DEPLOYED (or state still loading)
 *  inactive  — WAF not enabled on the dispatcher
 * Form B: only the WAF UNITS are classified — the internal Dispatchers (behind a Master), exactly the rows of the /waf
 * list. A Dispatcher without a Master has no WAF hop: no row, so no counter either (its domains are « WAF impossible »).
 */
import { useQuery } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { traefikApi } from '../services/api';
import { useWafStatuses } from './useWafStatus';
import type { TraefikInstance } from '../types';
import { isInternalDispatcher } from '../lib/wafEligibility';

export interface WafCounts { running: number; degraded: number; toDeploy: number; inactive: number }

export function useWafSummary() {
  const { data: instances, isLoading } = useQuery<TraefikInstance[]>({
    queryKey: ['traefik-instances'],
    queryFn: () => traefikApi.getInstances().then((res: AxiosResponse) => res.data),
  });
  const dispatchers = (instances || [])
    .filter(i => i.role === 'DISPATCHER')
    .sort((a, b) => a.name.localeCompare(b.name));
  const units = dispatchers.filter(isInternalDispatcher);
  // Real state only for WAF-enabled units — one getWafStatus each (shared cache with the badges).
  const wafEnabledIds = units.filter(d => d.wafEnabled).map(d => d.id);
  const statuses = useWafStatuses(wafEnabledIds);

  const counts: WafCounts = { running: 0, degraded: 0, toDeploy: 0, inactive: 0 };
  for (const d of units) {
    if (!d.wafEnabled) { counts.inactive++; continue; }
    const s = statuses.get(d.id);
    if (s?.data?.status === 'RUNNING') counts.running++;
    else if (s?.data?.status === 'STOPPED' || s?.data?.status === 'NOT_FOUND' || s?.isError) counts.degraded++;
    else counts.toDeploy++; // NOT_DEPLOYED (or still loading): intent recorded, container not up
  }
  return { instances, dispatchers, units, statuses, counts, isLoading };
}
