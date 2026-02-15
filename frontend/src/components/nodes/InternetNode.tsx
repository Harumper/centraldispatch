import { memo, useState, useEffect } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { GlobeAltIcon, SignalIcon, SignalSlashIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';

interface InternetNodeData {
  label?: string;
}

function InternetNode({ data, selected }: NodeProps<InternetNodeData>) {
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [latency, setLatency] = useState<number | null>(null);
  const [checking, setChecking] = useState<boolean>(false);

  // Check internet connectivity periodically
  useEffect(() => {
    const checkConnectivity = async () => {
      setChecking(true);
      const start = Date.now();
      try {
        // Try to fetch a small resource
        const response = await fetch('/api/health', {
          method: 'HEAD',
          cache: 'no-store',
          signal: AbortSignal.timeout(5000)
        });
        const end = Date.now();
        setLatency(end - start);
        setIsOnline(response.ok);
      } catch (error) {
        setIsOnline(false);
        setLatency(null);
      }
      setChecking(false);
    };

    checkConnectivity();
    const interval = setInterval(checkConnectivity, 30000); // Check every 30s

    return () => clearInterval(interval);
  }, []);

  const handleClass = `w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-emerald-500`;

  return (
    <div
      className={clsx(
        'px-5 py-4 rounded-xl border-2 min-w-[180px] transition-all relative overflow-hidden',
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
          <div className="relative">
            <GlobeAltIcon
              className={clsx(
                'h-8 w-8 mr-3 transition-all',
                isOnline ? 'text-emerald-400' : 'text-red-400',
                checking && 'animate-spin'
              )}
            />
            {/* Orbiting dot animation */}
            {isOnline && !checking && (
              <div className="absolute inset-0 animate-spin" style={{ animationDuration: '3s' }}>
                <div className="absolute top-0 left-1/2 w-1.5 h-1.5 bg-emerald-400 rounded-full -translate-x-1/2 -translate-y-1" />
              </div>
            )}
          </div>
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
          <span className={clsx(
            'text-sm font-medium',
            isOnline ? 'text-emerald-400' : 'text-red-400'
          )}>
            {isOnline ? 'Connected' : 'Offline'}
          </span>
        </div>

        {/* Latency display */}
        {isOnline && latency !== null && (
          <span className={clsx(
            'text-xs px-2 py-0.5 rounded-full',
            latency < 100 ? 'bg-emerald-500/20 text-emerald-300' :
            latency < 300 ? 'bg-yellow-500/20 text-yellow-300' :
            'bg-orange-500/20 text-orange-300'
          )}>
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
