/**
 * Canvas — popover of a clicked SERVICE node: status, target (host:port or load balancer
 * strategy), backends with their B3 reachability, then the service's Traefik metrics
 * (service-<route>-<id8> on the dispatcher, FlowMetricsBody) and a link to the service page.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { XMarkIcon, CubeIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline';
import type { ReferenceType } from '@floating-ui/react';
import CanvasPopover from './CanvasPopover';
import FlowMetricsBody from './FlowMetricsBody';
import type { ServicePopoverData } from './useCanvasSelection';

interface Props { selection: ServicePopoverData; anchor: ReferenceType | null; onClose: () => void }

const ROW = 'bg-surface-tertiary/50 rounded p-2';
const LABEL = 'text-content-secondary';
const VALUE = 'font-semibold text-sm text-content-primary';
const STATUS_COLOR: Record<string, string> = { ONLINE: 'text-green-300', OFFLINE: 'text-red-300', DEGRADED: 'text-amber-300' };

export default function ServicePopover({ selection: s, anchor, onClose }: Props) {
  const { t } = useTranslation(['canvas']);
  const down = s.backends.filter(b => b.reachable === false);
  const target = s.loadBalancer ? `${(s.lbStrategy ?? 'ROUND_ROBIN').toLowerCase().replace(/_/g, ' ')} · ${t('canvas:entity.backendCount', { count: s.backends.length })}` : s.host ? `${s.host}${s.port ? `:${s.port}` : ''}` : '—';
  return (
    <CanvasPopover anchor={anchor} onClose={onClose} label={t('canvas:entity.serviceTitle')} testId="service-popover">
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><CubeIcon className="h-3.5 w-3.5" />{t('canvas:entity.serviceTitle')}</p>
          <h3 className="text-content-primary font-semibold truncate" title={s.name}>{s.name}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
      <div className="p-3 space-y-3 text-sm">
        <dl className="grid grid-cols-2 gap-2 text-xs" data-testid="service-info">
          <div className={ROW}><dt className={LABEL}>{t('canvas:entity.status')}</dt><dd className={`${VALUE} ${down.length ? 'text-red-300' : STATUS_COLOR[s.status] ?? ''}`}>{s.status}{down.length ? ` · ${t('canvas:entity.unreachableCount', { count: down.length })}` : ''}</dd></div>
          <div className={ROW}><dt className={LABEL}>{s.loadBalancer ? t('canvas:entity.loadBalancer') : t('canvas:entity.target')}</dt><dd className={`${VALUE} font-mono truncate`} title={target}>{target}</dd></div>
        </dl>
        {s.backends.length > 0 && (
          <ul className="space-y-1 text-xs" data-testid="service-backends">
            {s.backends.slice(0, 6).map((b, i) => (
              <li key={`${b.host}:${b.port}-${i}`} className={`${ROW} flex items-center gap-2`} title={b.lastError ?? undefined}>
                <span className={`inline-block h-2 w-2 rounded-full ${b.reachable === false ? 'bg-red-400' : b.reachable ? 'bg-emerald-400' : 'bg-gray-400'}`} />
                <span className="font-mono text-content-primary truncate">{b.host}:{b.port}</span>
                <span className="ml-auto text-content-muted">{b.reachable === false ? t('canvas:entity.unreachable') : b.reachable ? t('canvas:entity.reachable') : t('canvas:entity.unchecked')}</span>
              </li>
            ))}
            {s.backends.length > 6 && <li className="text-content-muted">+{s.backends.length - 6}</li>}
          </ul>
        )}
        <p className="text-xs text-content-secondary">{t('canvas:entity.metrics')}{s.flow ? ` · ${s.flow.instanceName}` : ''}</p>
        <FlowMetricsBody selection={s.flow} />
      </div>
      <div className="border-t border-border p-3" data-testid="panel-links">
        <Link to={s.destination} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-surface-tertiary text-content-secondary hover:text-content-primary transition-colors"><ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />{t('canvas:actions.openPage')}</Link>
      </div>
    </CanvasPopover>
  );
}
