// SPDX-License-Identifier: AGPL-3.0-or-later
import { memo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Handle, Position, NodeProps } from 'reactflow';
import { SignalIcon, SignalSlashIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import { latencyTier, measureApiLatency, TIER_STYLE, type LocalLatency } from './internetPlanet';
import InternetPlanet from '../InternetPlanet';

interface InternetNodeData {
  label?: string;
}

function InternetNode({ selected }: NodeProps<InternetNodeData>) {
  const { t } = useTranslation(['canvas']);
  // Lot A: React Query owns the 30 s polling — the interval and the value survive any
  // React Flow node churn, and every new measurement re-renders the badge (the previous
  // setInterval-in-effect version could go stale). measureApiLatency never throws.
  const { data } = useQuery<LocalLatency>({
    queryKey: ['internet-latency'],
    queryFn: measureApiLatency,
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const isOnline = data ? data.online : true; // optimistic before the first measurement
  const latency = data?.latencyMs ?? null;

  const tier = latencyTier(latency, isOnline);
  const style = TIER_STYLE[tier];
  const handleClass = `w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-emerald-500`;

  return (
    <div
      className={clsx(
        'px-5 py-4 rounded-xl border-2 w-[240px] transition-all relative overflow-hidden',
        isOnline
          ? 'border-cat-emerald-border bg-gradient-to-br from-emerald-900/30 to-emerald-950/50'
          : 'border-cat-red-border bg-gradient-to-br from-red-900/30 to-red-950/50',
        selected && 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-surface-primary'
      )}
    >
      {/* Animated background pulse when online */}
      {isOnline && (
        <div className="absolute inset-0 bg-emerald-500/5 animate-pulse" />
      )}

      {/* Bottom handle - Internet connects downward to infrastructure */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className={handleClass}
      />
      {/* Cert layer: cd-certs' ACME wire crosses the boundary (in on the right, out on the left to the CA) — never connectable */}
      <Handle type="target" position={Position.Right} id="right" className="opacity-0" isConnectable={false} />
      <Handle type="source" position={Position.Left} id="left" className="opacity-0" isConnectable={false} />

      {/* Header with globe */}
      <div className="flex items-center justify-between mb-3 relative">
        <div className="flex items-center">
          <InternetPlanet tier={tier} />
          <div>
            <span className="font-bold text-content-primary text-lg">Internet</span>
            <div className="text-xs text-content-secondary">World Wide Web</div>
          </div>
        </div>
      </div>

      {/* Status indicator */}
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-border/50">
        <div className="flex items-center gap-2">
          {isOnline ? (
            <SignalIcon className="h-4 w-4 text-cat-emerald-accent" />
          ) : (
            <SignalSlashIcon className="h-4 w-4 text-cat-red-accent" />
          )}
          <span className={clsx('text-sm font-medium', isOnline ? style.text : 'text-cat-red-accent')}>
            {isOnline ? 'Connected' : 'Offline'}
          </span>
        </div>

        {/* Latency display */}
        {isOnline && latency !== null && (
          // Honest label: this is the BROWSER → SERVER round trip, not "internet latency".
          <span className={clsx('text-xs px-2 py-0.5 rounded-full', style.badge)} data-testid="internet-latency"
            title={t('canvas:internetNode.latencyHint')}>
            {latency}ms
          </span>
        )}
      </div>

      {/* Connection info */}
      <div className="mt-2 text-xs text-content-muted">
        {t('canvas:node.externalEntrypoint')}
      </div>
    </div>
  );
}

export default memo(InternetNode);
