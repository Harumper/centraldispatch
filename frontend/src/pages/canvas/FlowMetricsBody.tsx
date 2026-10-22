// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas — the Traefik flow metrics block shared by the edge popover and the domain/service
 * popovers: polls the edge/node's series every 5 s while mounted, requests/s from two
 * readings ("measuring…" first), HTTP class split, latency, open connections, plus the
 * unavailable / no-data / no-descriptor states.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { flowQueryOptions, useFlowRates, formatRate, formatMs, percentOf, HTTP_CLASSES, type HttpClass } from './edgeFlow';
import { useAuthStore } from '../../stores/authStore';

const CLASS_COLOR: Record<HttpClass, string> = { '2xx': 'bg-emerald-400', '3xx': 'bg-sky-400', '4xx': 'bg-amber-400', '5xx': 'bg-red-400', other: 'bg-gray-400' };

export default function FlowMetricsBody({ selection }: { selection: EdgeFlowSelection | null }) {
  const { t } = useTranslation(['canvas']);
  const client = useAuthStore((s) => s.user?.role === 'CLIENT');
  const { data, isLoading, isError } = useQuery(flowQueryOptions(selection, client));
  const rates = useFlowRates(data, selection ? `${selection.instanceId}:${JSON.stringify(selection.filter)}` : null);
  if (!selection) return <p className="text-xs text-content-secondary bg-surface-tertiary/50 rounded p-2" data-testid="flow-none">{t('canvas:entity.noFlow')}</p>;
  const flow = data?.flow;
  return (
    <>
      {isLoading && <p className="text-content-muted text-xs">{t('canvas:stats.loading')}</p>}
      {isError && <p className="text-danger text-xs" role="alert">{t('canvas:flow.error')}</p>}
      {data && !data.available && <p className="text-xs text-warning bg-amber-500/10 border border-warning-border rounded p-2" data-testid="flow-unavailable">{t('canvas:flow.unavailable')}{data.reason ? ` — ${data.reason}` : ''}</p>}
      {flow && !flow.found && <p className="text-xs text-content-secondary bg-surface-tertiary/50 rounded p-2" data-testid="flow-no-data">{t('canvas:flow.noData')}</p>}
      {flow && flow.found && (
        <div className="space-y-3" data-testid="flow-metrics">
          <div className="bg-surface-tertiary/50 rounded p-3">
            <p className="text-xs text-content-secondary">{t('canvas:flow.rate')}</p>
            {rates
              ? <p className="text-2xl font-mono text-content-primary" data-testid="flow-rate">{formatRate(rates.reqPerSec)} <span className="text-sm text-content-muted">req/s</span></p>
              : <p className="text-content-muted text-sm" data-testid="flow-measuring">{t('canvas:flow.measuring')}</p>}
            <p className="text-[0.6875rem] text-content-muted">{t('canvas:flow.total', { count: flow.requestsTotal })}</p>
          </div>
          <div>
            <p className="text-xs text-content-secondary mb-1">{t('canvas:flow.codes')}</p>
            <div className="flex h-2 rounded overflow-hidden bg-surface-tertiary" aria-hidden="true">
              {HTTP_CLASSES.map(c => <div key={c} className={CLASS_COLOR[c]} style={{ width: `${percentOf(flow.byClass[c], flow.requestsTotal)}%` }} />)}
            </div>
            <dl className="grid grid-cols-4 gap-1 mt-2 text-xs">
              {HTTP_CLASSES.map(c => (
                <div key={c} className="bg-surface-tertiary/50 rounded p-1.5 text-center">
                  <dt className="text-content-secondary flex items-center justify-center gap-1"><span className={`inline-block h-2 w-2 rounded-full ${CLASS_COLOR[c]}`} />{c}</dt>
                  <dd className="font-mono font-semibold text-content-primary">{percentOf(flow.byClass[c], flow.requestsTotal)} %</dd>
                  {rates && <dd className="font-mono text-[0.625rem] text-content-muted">{formatRate(rates.byClassPerSec[c])}/s</dd>}
                </div>
              ))}
            </dl>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:flow.avgLatency')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatMs(flow.avgMs)}</dd></div>
            <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:flow.p95Latency')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatMs(flow.p95Ms)}</dd></div>
            {flow.openConnections !== null && <div className="bg-surface-tertiary/50 rounded p-2 col-span-2"><dt className="text-content-secondary">{t('canvas:flow.openConnections')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{flow.openConnections}</dd></div>}
          </dl>
          <p className="text-[0.6875rem] text-content-muted">{t('canvas:flow.refresh')}{rates ? ` · ${t('canvas:flow.window', { count: rates.windowSec })}` : ''}</p>
        </div>
      )}
    </>
  );
}
