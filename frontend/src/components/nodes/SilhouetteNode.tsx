// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Delegation D4 — a node outside the client's perimeter (its parent Master): drawn for the
 * structure only. The server sends { id, role } and nothing else; no stats, no panel.
 */
import { memo } from 'react';
import { Handle, Position } from 'reactflow';
import { useTranslation } from 'react-i18next';
import { LockClosedIcon } from '@heroicons/react/24/outline';

function SilhouetteNode({ data }: { data: { role?: string } }) {
  const { t } = useTranslation('canvas');
  return (
    <div className="px-4 py-3 rounded-xl border-2 border-dashed border-border bg-surface-secondary/40 text-content-muted min-w-[180px]" data-testid="silhouette-node">
      <Handle type="target" position={Position.Top} id="top" className="!bg-gray-500" />
      <div className="flex items-center gap-2 text-sm font-medium">
        <LockClosedIcon className="h-4 w-4" />
        {data.role === 'MASTER' ? t('silhouette.master') : t('silhouette.instance')}
      </div>
      <p className="text-xs mt-1">{t('silhouette.outOfScope')}</p>
      <Handle type="source" position={Position.Bottom} id="bottom" className="!bg-gray-500" />
    </div>
  );
}

export default memo(SilhouetteNode);
