// SPDX-License-Identifier: AGPL-3.0-or-later
import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { ShieldCheckIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { WafMode, WafLevel } from '../../types/models';
import { useWafStatus } from '../../hooks/useWafStatus';
import { wafRuntime, isWafDegraded, WAF_RUNTIME_LABEL } from '../../lib/nodeState';

interface WafNodeData {
  containerName: string;
  mode: WafMode;
  level: WafLevel;
  dispatcherName: string;
  /** Lot 1 canvas: the real runtime state comes from GET /waf/status of this dispatcher. */
  dispatcherId: string;
}

const levelColors: Record<WafLevel, string> = {
  LOW: 'text-cat-green-accent',
  MEDIUM: 'text-cat-amber-accent',
  HIGH: 'text-cat-orange-accent',
  PARANOID: 'text-cat-red-accent',
};

function WafNode({ data, selected }: NodeProps<WafNodeData>) {
  const handleClass = 'w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-amber-500';
  // Real state (docker inspect server-side, shared cache with the WAF pages): a stopped
  // or missing WAF must not look like a healthy one (mode/level are configuration only).
  const status = useWafStatus(data.dispatcherId);
  const runtime = wafRuntime(status);
  const degraded = isWafDegraded(runtime);
  const notDeployed = runtime === 'toDeploy';
  const dot = runtime === 'running' ? 'bg-green-500' : degraded ? 'bg-red-500' : 'bg-gray-500';

  return (
    <div
      className={clsx(
        'px-4 py-3 rounded-lg border-2 w-[240px] transition-all',
        degraded ? 'border-cat-red-border bg-red-500/10' : notDeployed ? 'border-gray-500 border-dashed bg-gray-500/10' : 'border-cat-amber-border bg-amber-500/10',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary'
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
          <ShieldCheckIcon className="h-5 w-5 text-cat-amber-accent mr-2" />
          <span className="font-semibold text-content-primary">WAF</span>
        </div>
        <div className={clsx('w-3 h-3 rounded-full', dot)} title={WAF_RUNTIME_LABEL[runtime]} data-testid="waf-dot" />
      </div>
      <div className={clsx('text-xs mb-2', degraded ? 'text-danger font-medium' : notDeployed ? 'text-content-secondary' : 'text-success')} data-testid="waf-runtime">
        {WAF_RUNTIME_LABEL[runtime]}
      </div>

      {/* Container name */}
      <div className="text-xs text-content-secondary mb-2 font-mono truncate">
        {data.containerName}
      </div>

      {/* Mode and Level badges */}
      <div className="flex items-center gap-2">
        <span
          className={clsx(
            'text-xs px-2 py-0.5 rounded',
            data.mode === 'BLOCK'
              ? 'bg-danger-bg text-danger'
              : 'badge-cat-yellow'
          )}
        >
          {data.mode}
        </span>
        <span className={clsx('text-xs', levelColors[data.level] || 'text-content-secondary')}>
          {data.level}
        </span>
      </div>

      {/* Dispatcher info */}
      <div className="text-xs text-content-muted mt-2">
        Protecting: {data.dispatcherName}
      </div>
    </div>
  );
}

export default memo(WafNode);
