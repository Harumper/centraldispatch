// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas — detail window of the Internet node (G2; a click opened nothing before).
 * ALWAYS: the local browser→server round trip (same React Query cache as the node's
 * 30 s polling — lot A) and the connection state. WHEN Globalping is enabled with a
 * public target: a "test from the world" button → per-region latencies via the backend
 * proxy (G1). Disabled/untargeted → a hint to Settings; unavailable → a clear message,
 * the local latency stays. Nothing here can break the canvas.
 */
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation } from '@tanstack/react-query';
import { XMarkIcon, GlobeAltIcon, ArrowTopRightOnSquareIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import CanvasWindow from './CanvasWindow';
import { settingsApi, systemApi, type GlobalLatencyAnswer } from '../../services/api';
import { latencyTier, measureApiLatency, TIER_STYLE, type LocalLatency } from '../../components/nodes/internetPlanet';
import type { AppSettings } from '../../types/models';

interface Props { windowId: string; onClose: () => void }

const ROW = 'bg-surface-tertiary/50 rounded p-2 flex items-center justify-between text-xs';

function RegionRows({ answer }: { answer: Extract<GlobalLatencyAnswer, { status: 'ok' }> }) {
  const { t } = useTranslation(['canvas']);
  return (
    <ul className="space-y-1.5" data-testid="global-regions">
      {answer.regions.map((r) => (
        <li key={`${r.continent}-${r.city}`} className={ROW} data-status={r.status}>
          <span className="text-content-secondary">{r.continent} · {r.city} ({r.country})</span>
          {r.status === 'ok'
            ? <span className="font-semibold text-content-primary">{r.latencyMs !== null ? `${r.latencyMs}ms` : '—'}</span>
            : <span className="font-semibold text-amber-300">{t('canvas:internetPopover.probeFailed')}</span>}
        </li>
      ))}
    </ul>
  );
}

/** PING mode and every probe lost every packet: the WAN filters ICMP, not a CD or Globalping fault. */
const icmpFiltered = (a: Extract<GlobalLatencyAnswer, { status: 'ok' }>) => a.mode === 'PING' && a.regions.length > 0 && a.regions.every((r) => r.lossPct === 100);

export default function InternetPopover({ windowId, onClose }: Props) {
  const { t } = useTranslation(['canvas']);
  // Same query key as the Internet node: the popover shows the LIVE value, no extra polling.
  const { data: local } = useQuery<LocalLatency>({ queryKey: ['internet-latency'], queryFn: measureApiLatency, refetchInterval: 30_000, retry: false });
  const { data: settings } = useQuery<AppSettings>({ queryKey: ['app-settings'], queryFn: () => settingsApi.getSettings().then(r => r.data), staleTime: 60_000 });
  const world = useMutation<GlobalLatencyAnswer>({ mutationFn: systemApi.globalLatency });

  const online = local ? local.online : true;
  const tier = latencyTier(local?.latencyMs ?? null, online);
  const configured = !!settings?.globalpingEnabled && !!settings?.globalpingTarget;
  const answer = world.data;

  return (
    <CanvasWindow windowId={windowId} label={t('canvas:internetPopover.title')} testId="internet-popover" header={(
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><GlobeAltIcon className="h-3.5 w-3.5" />{t('canvas:internetPopover.title')}</p>
          <h3 className="text-content-primary font-semibold">{online ? t('canvas:internetPopover.connected') : t('canvas:internetPopover.offline')}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
    )}>
      <div className="p-3 space-y-3 text-sm">
        <div className={ROW} data-testid="local-latency">
          <span className="text-content-secondary">{t('canvas:internetPopover.localLabel')}</span>
          <span className={`font-semibold ${TIER_STYLE[tier].text}`}>{online && local?.latencyMs !== null && local !== undefined ? `${local.latencyMs}ms` : '—'}</span>
        </div>
        <p className="text-[11px] text-content-muted">{t('canvas:internetNode.latencyHint')}</p>

        <p className="text-xs text-content-secondary font-medium pt-1">{t('canvas:internetPopover.worldTitle')}</p>
        {!configured ? (
          <p className="text-xs text-content-muted" data-testid="global-hint">
            {t('canvas:internetPopover.notConfigured')}{' '}
            <Link to="/settings?tab=monitoring" className="text-primary-400 hover:text-primary-300 inline-flex items-center gap-0.5">
              {t('canvas:internetPopover.openSettings')} <ArrowTopRightOnSquareIcon className="h-3 w-3" />
            </Link>
          </p>
        ) : (
          <>
            <button type="button" onClick={() => world.mutate()} disabled={world.isPending}
              className="w-full px-3 py-1.5 bg-primary-600 hover:bg-primary-700 rounded-lg text-white text-xs flex items-center justify-center gap-1.5 disabled:opacity-50">
              <ArrowPathIcon className={`h-3.5 w-3.5 ${world.isPending ? 'animate-spin' : ''}`} />
              {world.isPending ? t('canvas:internetPopover.measuring') : t('canvas:internetPopover.run', { target: settings?.globalpingTarget })}
            </button>
            {world.isError && <p className="text-xs text-amber-300" data-testid="global-unavailable">{t('canvas:internetPopover.unavailable')}</p>}
            {answer?.status === 'ok' && <RegionRows answer={answer} />}
            {answer?.status === 'ok' && icmpFiltered(answer) && <p className="text-xs text-amber-300" data-testid="global-icmp-hint">{t('canvas:internetPopover.icmpFiltered')}</p>}
            {answer?.status === 'unavailable' && <p className="text-xs text-amber-300" data-testid="global-unavailable">{t('canvas:internetPopover.unavailable')} — {answer.reason}</p>}
            {(answer?.status === 'disabled' || answer?.status === 'no_target') && (
              <p className="text-xs text-content-muted" data-testid="global-hint">{t('canvas:internetPopover.notConfigured')}</p>
            )}
          </>
        )}
      </div>
    </CanvasWindow>
  );
}
