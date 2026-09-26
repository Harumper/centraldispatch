import { memo } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { GlobeAltIcon, ShieldCheckIcon } from '@heroicons/react/24/solid';
import clsx from 'clsx';
import type { DomainSyncStatus } from '../../types/models';

interface DomainBlockData {
  id: string;
  name: string;
  provider: string;
  /** Split-DNS S2: resolved by the internal DNS (Technitium zone exists). */
  localZone?: boolean;
  certificateType: string;
  syncStatus: DomainSyncStatus;
  serviceCount: number;
  onlineCount: number;
  offlineCount: number;
}

const providerBadge: Record<string, { text: string; color: string }> = {
  OVH: { text: 'OVH', color: 'text-blue-400' },
  CLOUDFLARE: { text: 'CF', color: 'text-orange-400' },
  MANUAL: { text: 'DNS', color: 'text-gray-400' },
  LOCAL: { text: 'LCL', color: 'text-purple-400' },
};

const certBadge: Record<string, { text: string; cls: string } | undefined> = {
  LETSENCRYPT: { text: 'SSL', cls: 'bg-green-500/20 text-green-300' },
  MKCERT: { text: 'mkcert', cls: 'bg-blue-500/20 text-blue-300' },
  NONE: { text: 'No cert', cls: 'bg-gray-500/20 text-gray-400' },
};

const handleClass = 'w-3 h-3 border-2 border-gray-800 transition-all hover:scale-125 bg-[#10b981]';

function DomainBlockNode({ data, selected }: NodeProps<DomainBlockData>) {
  const prov = providerBadge[data.provider] || { text: data.provider, color: 'text-gray-400' };
  const cert = certBadge[data.certificateType];

  return (
    <div
      className={clsx(
        'rounded-lg border-2 border-green-500 bg-green-500/10 transition-all w-[240px]',
        selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-gray-900'
      )}
    >
      <Handle type="source" position={Position.Top} id="top" className={handleClass} />
      <Handle type="source" position={Position.Bottom} id="bottom" className={handleClass} />
      <Handle type="source" position={Position.Left} id="left" className={handleClass} />
      <Handle type="source" position={Position.Right} id="right" className={handleClass} />

      <div className="px-4 py-3">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center min-w-0 flex-1">
            <GlobeAltIcon className="h-5 w-5 text-green-400 mr-2 flex-shrink-0" />
            <span className="font-semibold text-white text-sm truncate">{data.name}</span>
          </div>
          <span className={clsx('text-xs font-bold px-1.5 py-0.5 rounded bg-gray-800 ml-2', prov.color)}>
            {prov.text}
          </span>
        </div>

        {/* Badges */}
        {data.localZone && (
          <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">Local DNS</span>
        )}
        {cert && (
          <div className="flex items-center gap-2 mb-3">
            <span className={clsx('flex items-center text-xs px-2 py-0.5 rounded', cert.cls)}>
              <ShieldCheckIcon className="h-3 w-3 mr-1" />
              {cert.text}
            </span>
          </div>
        )}

        {/* Service count */}
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-green-400">{data.serviceCount}</span>
            <span className="text-xs text-gray-400">services</span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-green-400" />
              <span className="text-green-400">{data.onlineCount}</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-400" />
              <span className="text-red-400">{data.offlineCount}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(DomainBlockNode);
