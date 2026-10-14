// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-4c — a node of an ephemeral canvas overlay (the Pro modules': the HA edge, replicas and
 * standby hosts of a selected Master; a backend agent at the end of a selected domain's issuance path).
 * Generic: the module that draws it gives its texts and tone; never in the store nor the layout.
 */
import { memo } from 'react';
import { Handle, Position, type NodeProps } from 'reactflow';
import clsx from 'clsx';
import { LockClosedIcon } from '@heroicons/react/24/solid';

export interface OverlayNodeData {
  tone: 'edge' | 'replica' | 'standby' | 'agent';
  title: string;
  subtitle?: string;
  badges?: Array<{ text: string; tone: 'ok' | 'warn' | 'bad' | 'info' }>;
  /** The lock: TLS ends here (and whose key). */
  lock?: string | null;
}

const TONE = { edge: 'border-amber-500 bg-amber-500/10', replica: 'border-purple-400 border-dashed bg-purple-500/10', standby: 'border-gray-400 border-dotted bg-gray-500/10', agent: 'border-emerald-500 bg-emerald-500/10' } as const;
const BADGE = { ok: 'bg-success-bg text-success', warn: 'bg-yellow-500/20 text-yellow-300', bad: 'bg-danger-bg text-danger', info: 'bg-surface-tertiary text-content-secondary' } as const;

function OverlayNode({ data }: NodeProps<OverlayNodeData>) {
  return (
    <div className={clsx('rounded-lg border-2 px-4 py-3 w-60', TONE[data.tone])} data-testid={`overlay-node-${data.tone}`}>
      <Handle type="target" position={Position.Top} id="top" className="opacity-0" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} id="bottom" className="opacity-0" isConnectable={false} />
      <Handle type="target" position={Position.Left} id="left" className="opacity-0" isConnectable={false} />
      <Handle type="source" position={Position.Right} id="right" className="opacity-0" isConnectable={false} />
      <p className="font-semibold text-content-primary text-sm truncate">{data.title}</p>
      {data.subtitle && <p className="text-xs text-content-muted truncate">{data.subtitle}</p>}
      {!!data.badges?.length && (
        <div className="flex flex-wrap gap-1 mt-2">{data.badges.map((b) => <span key={b.text} className={clsx('text-xs px-2 py-0.5 rounded', BADGE[b.tone])}>{b.text}</span>)}</div>
      )}
      {data.lock && <p className="flex items-center gap-1 mt-2 text-xs px-2 py-1 rounded bg-cyan-500/20 text-cyan-200" data-testid="overlay-lock"><LockClosedIcon className="h-3.5 w-3.5 flex-shrink-0" />{data.lock}</p>}
    </div>
  );
}

export default memo(OverlayNode);
