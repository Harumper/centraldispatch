// SPDX-License-Identifier: AGPL-3.0-or-later
import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { CubeIcon } from '@heroicons/react/24/outline';
import clsx from 'clsx';

interface ServiceContainerData {
  domainName: string;
  serviceCount: number;
  width: number;
  height: number;
}

function ServiceContainerNode({ data, selected }: NodeProps<ServiceContainerData>) {
  const handleClass = 'w-3 h-3 border-2 border-surface-secondary bg-orange-500 transition-all hover:scale-125';

  return (
    <div
      className={clsx(
        'rounded-xl border-2 border-dashed border-orange-500/40 bg-orange-500/5 transition-all',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary'
      )}
      style={{ width: data.width, height: data.height }}
    >
      <Handle type="target" position={Position.Top} id="top" className={handleClass} />

      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2 border-b border-orange-500/20">
        <CubeIcon className="h-4 w-4 text-cat-orange-accent" />
        <span className="text-sm font-medium text-cat-orange">{data.domainName}</span>
        <span className="text-xs text-content-muted ml-auto">{data.serviceCount} services</span>
      </div>

      {/* Children are rendered inside by ReactFlow via parentNode */}
    </div>
  );
}

export default memo(ServiceContainerNode);
