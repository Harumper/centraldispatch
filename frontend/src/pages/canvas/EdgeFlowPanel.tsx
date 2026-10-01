/**
 * Canvas interactive Lot 3 — side panel opened by a single click on an EDGE ("flow" mode of
 * the stats panel): requests/s derived from two consecutive readings (first one shows
 * "measuring…"), HTTP class split, average and p95 latency, open connections when Traefik
 * exposes them. Polled every 5 s while open; closes on X, Escape or a pane click (owner).
 */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { XMarkIcon, ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { flowQueryOptions, useFlowRates, formatRate, formatMs, percentOf, HTTP_CLASSES, type HttpClass } from './edgeFlow';
import { FlowLinks } from './PanelActions';

interface Props { selection: EdgeFlowSelection | null; onClose: () => void }

const CLASS_COLOR: Record<HttpClass, string> = { '2xx': 'bg-emerald-400', '3xx': 'bg-sky-400', '4xx': 'bg-amber-400', '5xx': 'bg-red-400', other: 'bg-gray-400' };

export default function EdgeFlowPanel({ selection, onClose }: Props) {
  const { t } = useTranslation(['canvas']);
  const { data, isLoading, isError } = useQuery(flowQueryOptions(selection));
  const rates = useFlowRates(data, selection ? `${selection.instanceId}:${JSON.stringify(selection.filter)}` : null);
  useEffect(() => {
    if (!selection) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection, onClose]);
  if (!selection) return null;

  const flow = data?.flow;
  return (
    <aside aria-label={t('canvas:flow.title')} data-testid="edge-flow-panel"
      className="absolute top-14 right-0 bottom-0 w-80 z-20 bg-surface-secondary/95 backdrop-blur border-l border-border shadow-xl overflow-y-auto">
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><ArrowsRightLeftIcon className="h-3.5 w-3.5" />{t('canvas:flow.title')} · {selection.instanceName}</p>
          <h3 className="text-content-primary font-semibold truncate" title={selection.title}>{selection.title}</h3>
          <p className="text-[11px] text-content-muted font-mono truncate" title={selection.subtitle}>{selection.subtitle}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
      <div className="p-4 space-y-4 text-sm">
        {isLoading && <p className="text-content-muted text-xs">{t('canvas:stats.loading')}</p>}
        {isError && <p className="text-red-300 text-xs" role="alert">{t('canvas:flow.error')}</p>}
        {data && !data.available && <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2" data-testid="flow-unavailable">{t('canvas:flow.unavailable')}{data.reason ? ` — ${data.reason}` : ''}</p>}
        {flow && !flow.found && <p className="text-xs text-content-muted bg-surface-tertiary/50 rounded p-2" data-testid="flow-no-data">{t('canvas:flow.noData')}</p>}
        {flow && flow.found && (
          <div className="space-y-3" data-testid="flow-metrics">
            <div className="bg-surface-tertiary/50 rounded p-3">
              <p className="text-xs text-content-muted">{t('canvas:flow.rate')}</p>
              {rates
                ? <p className="text-2xl font-mono text-content-primary" data-testid="flow-rate">{formatRate(rates.reqPerSec)} <span className="text-sm text-content-muted">req/s</span></p>
                : <p className="text-content-muted text-sm" data-testid="flow-measuring">{t('canvas:flow.measuring')}</p>}
              <p className="text-[11px] text-content-muted">{t('canvas:flow.total', { count: flow.requestsTotal })}</p>
            </div>
            <div>
              <p className="text-xs text-content-muted mb-1">{t('canvas:flow.codes')}</p>
              <div className="flex h-2 rounded overflow-hidden bg-surface-tertiary" aria-hidden="true">
                {HTTP_CLASSES.map(c => <div key={c} className={CLASS_COLOR[c]} style={{ width: `${percentOf(flow.byClass[c], flow.requestsTotal)}%` }} />)}
              </div>
              <dl className="grid grid-cols-4 gap-1 mt-2 text-xs">
                {HTTP_CLASSES.map(c => (
                  <div key={c} className="bg-surface-tertiary/50 rounded p-1.5 text-center">
                    <dt className="text-content-muted flex items-center justify-center gap-1"><span className={`inline-block h-2 w-2 rounded-full ${CLASS_COLOR[c]}`} />{c}</dt>
                    <dd className="font-mono text-content-primary">{percentOf(flow.byClass[c], flow.requestsTotal)} %</dd>
                    {rates && <dd className="font-mono text-[10px] text-content-muted">{formatRate(rates.byClassPerSec[c])}/s</dd>}
                  </div>
                ))}
              </dl>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-muted">{t('canvas:flow.avgLatency')}</dt><dd className="font-mono text-content-primary">{formatMs(flow.avgMs)}</dd></div>
              <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-muted">{t('canvas:flow.p95Latency')}</dt><dd className="font-mono text-content-primary">{formatMs(flow.p95Ms)}</dd></div>
              {flow.openConnections !== null && <div className="bg-surface-tertiary/50 rounded p-2 col-span-2"><dt className="text-content-muted">{t('canvas:flow.openConnections')}</dt><dd className="font-mono text-content-primary">{flow.openConnections}</dd></div>}
            </dl>
            <p className="text-[11px] text-content-muted">{t('canvas:flow.refresh')}{rates ? ` · ${t('canvas:flow.window', { count: rates.windowSec })}` : ''}</p>
          </div>
        )}
      </div>
      <FlowLinks selection={selection} />
    </aside>
  );
}
