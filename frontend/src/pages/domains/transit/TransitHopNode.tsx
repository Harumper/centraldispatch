// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * A hop of the transit graph (Internet, Master, WAF, Dispatcher, backend) — a CALM card, the emphasis is on the
 * edges: its kind, its name, « TLS ended here » with what it serves (owner / mode / custody, stacked) or
 * « crossed », and for a backend where it lives (local / VPN) and its cert agent (Pro). Read only: hidden handles.
 * Fixed size (transitLayout's NODE_W_REM × NODE_H_REM) so the layout cannot overlap; the handles sit mid-height.
 */
import { Handle, Position, type NodeProps } from 'reactflow';
import { useTranslation } from 'react-i18next';
import type { TransitNode } from '../../../lib/transitPath';

export interface HopData { node: TransitNode; showAgent: boolean }
const HANDLE = '!w-1 !h-1 !min-w-0 !min-h-0 !border-0 !bg-transparent';

export default function TransitHopNode({ data }: NodeProps<HopData>) {
  const { t } = useTranslation('domains');
  const n = data.node;
  return (
    <div className="w-[14rem] h-[9.5rem] overflow-hidden rounded-lg border border-border bg-surface-secondary px-3 py-2 text-sm shadow-sm" data-testid={`transit-node-${n.kind}`}>
      {n.kind !== 'internet' && <Handle type="target" position={Position.Left} isConnectable={false} className={HANDLE} />}
      <p className="text-[0.65rem] uppercase tracking-wide text-content-muted">{t(`transit.nodes.${n.kind}`)}</p>
      <p className="text-content-primary [overflow-wrap:anywhere] leading-snug line-clamp-2" title={n.name}>{n.name}</p>
      {n.kind !== 'internet' && (n.terminates ? (
        <div className="mt-1 text-xs text-success" data-testid="transit-terminates">
          <p className="font-medium">{t('transit.terminates')}</p>
          {n.cert && (
            <ul className="text-content-secondary">
              <li>{t(`transit.owner.${n.cert.owner}`)}</li>
              {n.cert.mode && <li>{t(`transit.mode.${n.cert.mode}`)}</li>}
              {n.cert.custody && <li>{t(`transit.custody.${n.cert.custody}`)}</li>}
            </ul>
          )}
        </div>
      ) : <p className="mt-1 text-xs text-content-muted">{t('transit.crossed')}</p>)}
      {n.endpoint && (
        <p className="mt-1 flex flex-wrap gap-1 text-xs">
          <span className="rounded px-1.5 py-0.5 bg-surface-tertiary text-content-secondary">{t(`transit.location.${n.endpoint.location}`)}</span>
          {data.showAgent && n.endpoint.agent && <span className="rounded px-1.5 py-0.5 bg-cat-agent-badge text-cat-agent" data-testid="transit-agent">{t('transit.agent')}</span>}
        </p>
      )}
      {n.kind !== 'backend' && <Handle type="source" position={Position.Right} isConnectable={false} className={HANDLE} />}
    </div>
  );
}
