// SPDX-License-Identifier: AGPL-3.0-or-later
import { useTranslation } from 'react-i18next';
import { memo, useState } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import {
  CubeIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CheckCircleIcon,
  XCircleIcon,
  SignalIcon,
} from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { ServiceStatus } from '../../types/models';

interface ServiceGroupService {
  id?: string;
  name: string;
  host?: string | null;
  port?: number | null;
  status: ServiceStatus;
  routes?: { id: string }[];
  backends?: { port: number; protocol: string; backend?: { host: string } | null }[];
}

interface ServiceGroupNodeData {
  name?: string;
  services: ServiceGroupService[];
}

function ServiceGroupNode({ data, selected }: NodeProps<ServiceGroupNodeData>) {
  const { t } = useTranslation('canvas');
  const [expanded, setExpanded] = useState<boolean>(false);

  const services = data.services || [];
  const totalServices = services.length;

  // Count online/offline
  const onlineCount = services.filter((s) => s.status === 'ONLINE').length;
  const offlineCount = totalServices - onlineCount;

  const handleClass =
    'w-3 h-3 border-2 border-surface-secondary transition-all hover:scale-125 bg-orange-500';

  return (
    <div
      className={clsx(
        'rounded-lg border-2 transition-all bg-surface-secondary/90',
        offlineCount > 0 ? 'border-cat-orange-border' : 'border-orange-400',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary',
        'w-[240px]'
      )}
    >
      {/* Handles */}
      <Handle type="target" position={Position.Top} id="top" className={handleClass} />
      <Handle type="target" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="target" position={Position.Left} id="left" className={handleClass} />
      <Handle type="target" position={Position.Right} id="right" className={handleClass} />

      {/* Header */}
      <div className="px-4 py-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center">
            <CubeIcon className="h-5 w-5 text-cat-orange-accent mr-2" />
            <span className="font-semibold text-content-primary text-sm">
              {data.name || 'Services'}
            </span>
          </div>
          <span className="text-2xl font-bold text-cat-orange-accent">{totalServices}</span>
        </div>

        {/* Status summary */}
        <div className="flex items-center gap-3 mb-2">
          <div className="flex items-center text-xs">
            <CheckCircleIcon className="h-3 w-3 text-cat-green-accent mr-1" />
            <span className="text-cat-green-accent">{onlineCount}</span>
          </div>
          {offlineCount > 0 && (
            <div className="flex items-center text-xs">
              <XCircleIcon className="h-3 w-3 text-cat-red-accent mr-1" />
              <span className="text-cat-red-accent">{offlineCount}</span>
            </div>
          )}
        </div>

        {/* Expand button */}
        <button
          onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
            e.stopPropagation();
            setExpanded(!expanded);
          }}
          className="w-full flex items-center justify-between text-xs text-content-secondary hover:text-content-primary transition-colors py-1 px-2 rounded bg-surface-tertiary/50 hover:bg-border-secondary/50"
        >
          <span>{t('canvas:node.viewServices')}</span>
          {expanded ? (
            <ChevronUpIcon className="h-4 w-4" />
          ) : (
            <ChevronDownIcon className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Expanded services list */}
      {expanded && (
        <div className="border-t border-border px-2 py-2 max-h-[250px] overflow-y-auto">
          <div className="space-y-1">
            {services.map((service, idx) => (
              <div
                key={service.id || idx}
                className="flex items-center justify-between text-xs px-2 py-2 rounded bg-surface-tertiary/70 hover:bg-border-secondary/70"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {service.status === 'ONLINE' ? (
                    <SignalIcon className="h-3 w-3 text-cat-green-accent flex-shrink-0" />
                  ) : (
                    <SignalIcon className="h-3 w-3 text-cat-red-accent flex-shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-content-primary truncate font-medium">
                      {service.name}
                    </div>
                    <div className="text-content-muted font-mono text-[10px] truncate">
                      {service.backends?.length ? `${service.backends[0].protocol}://${service.backends[0].backend?.host || '?'}:${service.backends[0].port}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 ml-2">
                  {service.routes && service.routes.length > 0 && (
                    <span className="text-content-muted text-[10px]">
                      {service.routes.length} route{service.routes.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(ServiceGroupNode);
