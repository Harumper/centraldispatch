import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { ShieldCheckIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { WafMode, WafLevel } from '../../types/models';

interface WafNodeData {
  containerName: string;
  mode: WafMode;
  level: WafLevel;
  dispatcherName: string;
}

const levelColors: Record<WafLevel, string> = {
  LOW: 'text-green-400',
  MEDIUM: 'text-amber-400',
  HIGH: 'text-orange-400',
  PARANOID: 'text-red-400',
};

function WafNode({ data, selected }: NodeProps<WafNodeData>) {
  const handleClass = 'w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-amber-500';

  return (
    <div
      className={clsx(
        'px-4 py-3 rounded-lg border-2 min-w-[180px] transition-all',
        'border-amber-500 bg-amber-500/10',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900'
      )}
    >
      {/* Handles */}
      <Handle type="target" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="target" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center">
          <ShieldCheckIcon className="h-5 w-5 text-amber-400 mr-2" />
          <span className="font-semibold text-white">WAF</span>
        </div>
        <div className="w-3 h-3 rounded-full bg-green-500" />
      </div>

      {/* Container name */}
      <div className="text-xs text-gray-400 mb-2 font-mono truncate">
        {data.containerName}
      </div>

      {/* Mode and Level badges */}
      <div className="flex items-center gap-2">
        <span
          className={clsx(
            'text-xs px-2 py-0.5 rounded',
            data.mode === 'BLOCK'
              ? 'bg-red-500/20 text-red-300'
              : 'bg-yellow-500/20 text-yellow-300'
          )}
        >
          {data.mode}
        </span>
        <span className={clsx('text-xs', levelColors[data.level] || 'text-gray-400')}>
          {data.level}
        </span>
      </div>

      {/* Dispatcher info */}
      <div className="text-xs text-gray-500 mt-2">
        Protecting: {data.dispatcherName}
      </div>
    </div>
  );
}

export default memo(WafNode);
