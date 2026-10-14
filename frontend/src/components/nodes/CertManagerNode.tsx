// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — cd-certs on the canvas (certificate layer): who issues. Its state from the cert-manager's
 * health and heartbeat — down / inert (issuer off) / active —, a reported drift, failing renewals,
 * queued jobs. The source of the issuance path drawn for a selected domain.
 * Lot 2 (night): drawn as an INTERNAL engine (dashed, no published port) — its link goes OUT, to the CA.
 */
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Handle, Position, type NodeProps } from 'reactflow';
import clsx from 'clsx';
import { ShieldCheckIcon } from '@heroicons/react/24/outline';
import type { CertManagerNodeData } from '../../stores/canvasCertManagerNode';

const STATE_CLASS = { down: 'border-red-500 bg-red-500/10', inert: 'border-yellow-500 bg-yellow-500/10', active: 'border-cyan-500 bg-cyan-500/10' } as const; // the border is dashed: an internal engine, not an edge container

function CertManagerNode({ data, selected }: NodeProps<CertManagerNodeData>) {
  const { t } = useTranslation('canvas');
  const state = !data.alive ? 'down' : data.active ? 'active' : 'inert';
  return (
    <div className={clsx('rounded-lg border-2 border-dashed transition-all w-60 px-4 py-3', STATE_CLASS[state], selected && 'ring-2 ring-primary-500 ring-offset-2 ring-offset-surface-primary')} data-testid="cert-manager-node" data-state={state}>
      <Handle type="source" position={Position.Bottom} id="bottom" className="w-3 h-3 border-2 border-surface-secondary bg-cyan-500" isConnectable={false} />
      <Handle type="source" position={Position.Right} id="right" className="w-3 h-3 border-2 border-surface-secondary bg-cyan-500" isConnectable={false} />
      <Handle type="source" position={Position.Left} id="left" className="w-3 h-3 border-2 border-surface-secondary bg-cyan-500" isConnectable={false} />
      <div className="flex items-center gap-2 mb-2">
        <ShieldCheckIcon className="h-5 w-5 text-cyan-400 flex-shrink-0" />
        <span className="font-semibold text-content-primary text-sm truncate">cd-certs</span>
        <span className="text-xs text-content-muted truncate">{t('certLayer.node.role')}</span>
      </div>
      <p className="text-xs text-content-muted mb-2" data-testid="cert-manager-internal">{t('certLayer.node.internal')}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={clsx('text-xs px-2 py-0.5 rounded', state === 'active' ? 'bg-success-bg text-success' : state === 'inert' ? 'bg-yellow-500/20 text-yellow-300' : 'bg-danger-bg text-danger')} data-testid="cert-manager-state">
          {t(`certLayer.node.${state}`)}
        </span>
        {data.drift && <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-300">{t('certLayer.node.drift')}</span>}
        {data.failing > 0 && <span className="text-xs px-2 py-0.5 rounded bg-danger-bg text-danger">{t('certLayer.node.failing', { count: data.failing })}</span>}
        {data.pendingJobs > 0 && <span className="text-xs px-2 py-0.5 rounded bg-surface-tertiary text-content-secondary">{t('certLayer.node.jobs', { count: data.pendingJobs })}</span>}
      </div>
      {/* T3 (domain view): this domain's terminating node issues its own certificate — no « provides » link */}
      {data.domainSelfIssued && <p className="mt-2 text-xs text-purple-300" data-testid="cert-manager-self-issued">{t('certLayer.node.selfIssued')}</p>}
    </div>
  );
}

export default memo(CertManagerNode);
