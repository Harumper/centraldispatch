// SPDX-License-Identifier: AGPL-3.0-or-later
import { memo, useState, useEffect } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { SignalIcon, SignalSlashIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import { systemApi } from '../../services/api';
import { latencyTier, TIER_STYLE, type LatencyTier } from './internetPlanet';

/** A small planet: ocean disc tinted by the latency tier, land masses slowly rotating while connected. */
function Planet({ tier, spinning }: { tier: LatencyTier; spinning: boolean }) {
  const c = TIER_STYLE[tier];
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 mr-3" data-testid="internet-planet" data-tier={tier} data-spinning={spinning} aria-hidden="true">
      <defs><clipPath id="planet-clip"><circle cx="16" cy="16" r="13" /></clipPath></defs>
      <circle cx="16" cy="16" r="13" fill={c.ocean} />
      <g clipPath="url(#planet-clip)" className={clsx(spinning && 'animate-spin')} style={{ transformOrigin: '16px 16px', animationDuration: '14s' }}>
        <ellipse cx="10" cy="11" rx="5" ry="3.2" fill={c.land} />
        <ellipse cx="22" cy="18" rx="4.5" ry="3" fill={c.land} />
        <ellipse cx="12" cy="23" rx="3.5" ry="2" fill={c.land} />
        <ellipse cx="26" cy="8" rx="2.2" ry="1.6" fill={c.land} />
      </g>
      <circle cx="16" cy="16" r="13" fill="none" stroke={c.land} strokeOpacity="0.5" strokeWidth="1" />
    </svg>
  );
}

interface InternetNodeData {
  label?: string;
}

function InternetNode({ selected }: NodeProps<InternetNodeData>) {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [latency, setLatency] = useState<number | null>(null);

  // Check internet connectivity periodically
  useEffect(() => {
    const checkConnectivity = async () => {
      const start = Date.now();
      try {
        // Lot 2: through the shared Axios client (interceptors, auth), not a raw fetch.
        await systemApi.getHealth();
        setLatency(Date.now() - start);
        setIsOnline(true);
      } catch {
        setIsOnline(false);
        setLatency(null);
      }
    };

    checkConnectivity();
    const interval = setInterval(checkConnectivity, 30000); // Check every 30s

    return () => clearInterval(interval);
  }, []);

  const tier = latencyTier(latency, isOnline);
  const style = TIER_STYLE[tier];
  const handleClass = `w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-emerald-500`;

  return (
    <div
      className={clsx(
        'px-5 py-4 rounded-xl border-2 w-[240px] transition-all relative overflow-hidden',
        isOnline
          ? 'border-emerald-500 bg-gradient-to-br from-emerald-900/30 to-emerald-950/50'
          : 'border-red-500 bg-gradient-to-br from-red-900/30 to-red-950/50',
        selected && 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-gray-900'
      )}
    >
      {/* Animated background pulse when online */}
      {isOnline && (
        <div className="absolute inset-0 bg-emerald-500/5 animate-pulse" />
      )}

      {/* Only bottom handle - Internet connects downward to infrastructure */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className={handleClass}
      />

      {/* Header with globe */}
      <div className="flex items-center justify-between mb-3 relative">
        <div className="flex items-center">
          <Planet tier={tier} spinning={isOnline} />
          <div>
            <span className="font-bold text-white text-lg">Internet</span>
            <div className="text-xs text-gray-400">World Wide Web</div>
          </div>
        </div>
      </div>

      {/* Status indicator */}
      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-700/50">
        <div className="flex items-center gap-2">
          {isOnline ? (
            <SignalIcon className="h-4 w-4 text-emerald-400" />
          ) : (
            <SignalSlashIcon className="h-4 w-4 text-red-400" />
          )}
          <span className={clsx('text-sm font-medium', isOnline ? style.text : 'text-red-400')}>
            {isOnline ? 'Connected' : 'Offline'}
          </span>
        </div>

        {/* Latency display */}
        {isOnline && latency !== null && (
          <span className={clsx('text-xs px-2 py-0.5 rounded-full', style.badge)} data-testid="internet-latency">
            {latency}ms
          </span>
        )}
      </div>

      {/* Connection info */}
      <div className="mt-2 text-xs text-gray-500">
        External traffic entrypoint
      </div>
    </div>
  );
}

export default memo(InternetNode);
