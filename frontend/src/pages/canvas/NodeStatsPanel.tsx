/**
 * Canvas interactive — popover anchored to a clicked container node: identity (image, state,
 * uptime, ports) + live Docker stats (CPU, memory bar, network, block I/O) refreshed every 5 s
 * while open, actions bar at the bottom (page, logs, Recreate — see PanelActions). Dismissal
 * (outside press, Escape) is CanvasPopover's; pan/zoom and pane click close it from the owner.
 */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { XMarkIcon, CpuChipIcon } from '@heroicons/react/24/outline';
import { statsQueryOptions, formatBytes, formatUptime, type StatsSelection } from './nodeStats';
import { ContainerActions } from './PanelActions';
import CanvasPopover from './CanvasPopover';
import type { ReferenceType } from '@floating-ui/react';

interface Props { selection: StatsSelection | null; anchor: ReferenceType | null; onClose: () => void; onRecreate?: (sel: StatsSelection) => void; recreateDisabled?: boolean }

export default function NodeStatsPanel({ selection, anchor, onClose, onRecreate, recreateDisabled }: Props) {
  const { t } = useTranslation(['canvas']);
  const { data, isLoading, isError } = useQuery(statsQueryOptions(selection));
  if (!selection) return null;

  const c = data?.container; const s = data?.stats;
  const memPct = s?.memoryPercent ?? null;
  return (
    <CanvasPopover anchor={anchor} onClose={onClose} label={t('canvas:stats.title')} testId="node-stats-panel">
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted">{selection.subtitle}</p>
          <h3 className="text-content-primary font-semibold truncate" title={selection.title}>{selection.title}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
      <div className="p-3 space-y-3 text-sm">
        {isLoading && <p className="text-content-muted text-xs">{t('canvas:stats.loading')}</p>}
        {isError && <p className="text-red-300 text-xs" role="alert">{t('canvas:stats.error')}</p>}
        {data && (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-testid="container-info">
              <dt className="text-content-secondary">{t('canvas:stats.state')}</dt><dd className={c?.state === 'running' ? 'text-green-300' : 'text-red-300'}>{c?.state ?? (data.found ? '?' : t('canvas:stats.notFound'))}</dd>
              <dt className="text-content-secondary">{t('canvas:stats.image')}</dt><dd className="font-mono text-content-primary truncate" title={c?.image ?? ''}>{c?.image ?? '—'}</dd>
              <dt className="text-content-secondary">{t('canvas:stats.uptime')}</dt><dd className="text-content-primary">{formatUptime(c?.uptimeSec)}</dd>
              <dt className="text-content-secondary">{t('canvas:stats.ports')}</dt><dd className="font-mono text-content-primary">{c?.ports?.length ? c.ports.join(', ') : '—'}</dd>
            </dl>
            {!data.available && <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2" data-testid="stats-unavailable">{t('canvas:stats.unavailable')}{data.reason ? ` — ${data.reason}` : ''}</p>}
            {s && (
              <div className="space-y-3" data-testid="live-stats">
                <div>
                  <div className="flex justify-between text-xs mb-1"><span className="text-content-muted flex items-center gap-1"><CpuChipIcon className="h-3.5 w-3.5" />{t('canvas:stats.cpu')}</span><span className="text-content-primary font-mono">{s.cpuPercent} %</span></div>
                  <div className="h-1.5 rounded bg-surface-tertiary"><div className="h-1.5 rounded bg-sky-400" style={{ width: `${Math.min(100, s.cpuPercent)}%` }} /></div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1"><span className="text-content-muted">{t('canvas:stats.memory')}</span><span className="text-content-primary font-mono">{formatBytes(s.memoryUsedBytes)}{s.memoryLimitBytes ? ` / ${formatBytes(s.memoryLimitBytes)}` : ''}</span></div>
                  <div className="h-1.5 rounded bg-surface-tertiary"><div className={`h-1.5 rounded ${memPct !== null && memPct > 85 ? 'bg-red-400' : 'bg-emerald-400'}`} style={{ width: `${memPct !== null ? Math.min(100, memPct) : 0}%` }} /></div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:stats.netIn')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatBytes(s.netRxBytes)}</dd></div>
                  <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:stats.netOut')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatBytes(s.netTxBytes)}</dd></div>
                  <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:stats.blockRead')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatBytes(s.blockReadBytes)}</dd></div>
                  <div className="bg-surface-tertiary/50 rounded p-2"><dt className="text-content-secondary">{t('canvas:stats.blockWrite')}</dt><dd className="font-mono font-semibold text-sm text-content-primary">{formatBytes(s.blockWriteBytes)}</dd></div>
                </dl>
                <p className="text-[11px] text-content-muted">{t('canvas:stats.refresh')}{s.pids !== null ? ` · ${t('canvas:stats.pids', { count: s.pids })}` : ''}</p>
              </div>
            )}
          </>
        )}
      </div>
      <ContainerActions selection={selection} onRecreate={onRecreate} recreateDisabled={recreateDisabled || c?.state === undefined} />
    </CanvasPopover>
  );
}
