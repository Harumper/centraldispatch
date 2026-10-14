// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot 2 (night) — the CA the certificate engine issues from, beside cd-certs (certificate layer): the ACME
 * directory (Let's Encrypt production / staging, or a private CA), reached OUTWARD over ACME, the DNS-01
 * challenges answered through the DNS provider. External — like Internet, never a hop of the traffic.
 */
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Handle, Position, type NodeProps } from 'reactflow';
import { CloudIcon } from '@heroicons/react/24/outline';
import { caKind } from '../../lib/caKind';


function CaNode({ data }: NodeProps<{ directory: string | null }>) {
  const { t } = useTranslation('canvas');
  const kind = caKind(data.directory);
  const host = (() => { try { return data.directory ? new URL(data.directory).host : null; } catch { return null; } })();
  return (
    <div className="rounded-lg border-2 border-dashed border-gray-400 bg-surface-secondary/60 w-60 px-4 py-3" data-testid="ca-node" data-kind={kind}>
      <Handle type="target" position={Position.Left} id="left" className="opacity-0" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="right" className="opacity-0" isConnectable={false} />
      <div className="flex items-center gap-2 mb-1">
        <CloudIcon className="h-5 w-5 text-content-secondary flex-shrink-0" />
        <span className="font-semibold text-content-primary text-sm truncate">{t(`certLayer.ca.${kind}`)}</span>
      </div>
      {kind === 'other' && host && <p className="text-xs text-content-muted truncate">{host}</p>}
      <p className="text-xs text-content-muted">{t('certLayer.ca.how')}</p>
    </div>
  );
}

export default memo(CaNode);
