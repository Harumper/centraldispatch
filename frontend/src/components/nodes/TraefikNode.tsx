// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { ServerStackIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { TraefikRole, TraefikStatus, EntryPoint } from '../../types/models';
import { instancePortLines } from '../../lib/instancePorts';
import { useStaticDrift } from '../../hooks/useStaticDrift';
import TerminationLock from './TerminationLock';

interface TraefikNodeData {
  id?: string;
  name: string;
  /** Dynamic config changed and not yet applied (auto-apply pending). */
  configDirty?: boolean;
  role: TraefikRole;
  status: TraefikStatus;
  httpPort: number;
  httpsPort: number;
  dashboardPort?: number | null;
  parentId?: string | null;
  entryPoints?: EntryPoint[];
  domains?: { id: string }[];
}

const statusColors: Record<TraefikStatus, string> = {
  RUNNING: 'bg-green-500',
  STOPPED: 'bg-red-500',
  ERROR: 'bg-yellow-500',
  PENDING: 'bg-gray-500',
};

const roleColors: Record<TraefikRole, string> = {
  MASTER: 'border-purple-500 bg-purple-500/10',
  DISPATCHER: 'border-blue-500 bg-blue-500/10',
};

function TraefikNode({ data, selected }: NodeProps<TraefikNodeData>) {
  const { t } = useTranslation('canvas');
  // Handle color based on role
  const handleColor = data.role === 'MASTER' ? 'bg-purple-500' : 'bg-blue-500';
  const handleClass = `w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 ${handleColor}`;
  // B4 projected on the canvas: WHERE a recreate is required (same cache as the instance page).
  const drift = useStaticDrift(data.id);
  const recreate = drift?.recreateRequired === true;

  return (
    <div
      className={clsx(
        'px-4 py-3 rounded-lg border-2 w-[240px] transition-all',
        roleColors[data.role] || 'border-gray-500 bg-gray-500/10',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900'
      )}
    >
      {/* 1 handle per side - same color as node role */}
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center">
          <ServerStackIcon className="h-5 w-5 text-primary-400 mr-2" />
          <span className="font-semibold text-white">{data.name}</span>
        </div>
        <div className={clsx('w-3 h-3 rounded-full', statusColors[data.status])} />
      </div>

      <TerminationLock nodeId={`traefik-${data.id}`} />

      {(recreate || data.configDirty) && (
        <div className="flex flex-wrap gap-1 mb-2">
          {recreate && (
            <span className="text-xs px-2 py-0.5 rounded bg-red-500/20 text-red-300" data-testid="recreate-required"
              title={t('canvas:node.recreateRequiredTitle', { reasons: (drift?.reasons ?? []).join(', ') })}>
              {t('canvas:node.recreateRequired')}
            </span>
          )}
          {data.configDirty && (
            <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300" data-testid="config-dirty" title={t('canvas:node.configPendingTitle')}>
              {t('canvas:node.configPending')}
            </span>
          )}
        </div>
      )}
      {/* Role badge */}
      <div className="flex items-center gap-2 mb-2">
        <span
          className={clsx(
            'text-xs px-2 py-0.5 rounded',
            data.role === 'MASTER'
              ? 'bg-purple-500/20 text-purple-300'
              : 'bg-blue-500/20 text-blue-300'
          )}
        >
          {data.role}
        </span>
        {data.domains && data.domains.length > 0 && (
          <span className="text-xs px-2 py-0.5 rounded bg-gray-700 text-gray-300">
            {data.domains.length} domain{data.domains.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Ports — real entrypoints; an internal dispatcher has no HTTPS (see lib/instancePorts) */}
      <div className="text-xs text-gray-400 space-y-1">
        {instancePortLines(data).map((l) => (
          <div key={`${l.kind}-${l.port}`}>
            {l.kind}: :{l.port}
            {l.name && <span className="text-gray-500"> ({l.name})</span>}
          </div>
        ))}
        {data.dashboardPort && <div>Dashboard: :{data.dashboardPort}</div>}
      </div>
    </div>
  );
}

export default memo(TraefikNode);
