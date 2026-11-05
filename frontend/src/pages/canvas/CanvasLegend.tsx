// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas legend (interactive canvas Lot 1). Opened from the toolbar, rendered as a
 * popover in the top-right corner BELOW the toolbar row — away from the tree's centre
 * and from the zoom controls (bottom-left) and mini-map (bottom-right). The former
 * bottom-left panel sat over the viewport and covered nodes.
 * Content: the real node states (canvas Lot 1), the edge states (Lot 2, option B) and
 * what the animation means.
 */
import { useTranslation } from 'react-i18next';
import { Panel } from 'reactflow';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { EDGE_HEALTHY_COLOR, EDGE_DOWN_COLOR, EDGE_UNKNOWN_COLOR } from '../../stores/canvasEdgeState';

interface Props { open: boolean; onClose: () => void; /** UI-3a: explain the certificate layer's marks while it is on. */ certLayer?: boolean }

const NODE_STATES: Array<{ key: string; swatch: string }> = [
  { key: 'wafRunning', swatch: 'bg-amber-500/30 border border-amber-500' },
  { key: 'wafDegraded', swatch: 'bg-red-500/30 border border-red-500' },
  { key: 'wafNotDeployed', swatch: 'border border-dashed border-gray-400' },
  { key: 'localDns', swatch: 'bg-purple-500/30 border border-purple-400' },
  { key: 'localCheckFail', swatch: 'bg-yellow-500/30 border border-yellow-400' },
  { key: 'noRoute', swatch: 'bg-amber-500/30 border border-amber-400' },
  { key: 'certIssue', swatch: 'bg-red-500/30 border border-red-400' },
  { key: 'backendUnreachable', swatch: 'bg-red-500/30 border border-red-500' },
  { key: 'recreateRequired', swatch: 'bg-red-500/30 border border-red-400' },
  { key: 'configPending', swatch: 'bg-amber-500/30 border border-amber-400' },
  { key: 'notAssigned', swatch: 'border border-yellow-400' },
];

const CERT_LAYER: Array<{ key: string; swatch: string }> = [
  { key: 'central', swatch: 'border border-dashed border-border' }, // no key mark on the block: CD holds the key (the default)
  { key: 'isolated', swatch: 'bg-purple-500/30 border border-purple-400' },
  { key: 'handover', swatch: 'bg-cyan-500/30 border border-cyan-400' },
  { key: 'failing', swatch: 'bg-red-500/30 border border-red-400' },
  // cd-certs' links: its ACME wire out through Internet to the CA, and « provides the certificates » to its consumers
  { key: 'acmeWire', swatch: 'h-0 rounded-none border-t-2 border-dotted border-cyan-400' },
  { key: 'provides', swatch: 'h-0 rounded-none border-t-2 border-dashed border-cyan-400' },
];

export default function CanvasLegend({ open, onClose, certLayer = false }: Props) {
  const { t } = useTranslation(['canvas']);
  if (!open) return null;
  return (
    <Panel position="top-right" className="mt-14 mr-0">
      <div role="dialog" aria-label={t('canvas:legend')} data-testid="canvas-legend"
        className="w-80 max-h-[70vh] overflow-y-auto bg-surface-secondary/95 backdrop-blur rounded-lg border border-border p-4 shadow-xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-content-primary text-sm font-semibold">{t('canvas:legend')}</h3>
          <button type="button" onClick={onClose} aria-label={t('canvas:legendClose')} className="text-content-secondary hover:text-content-primary">
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs font-medium text-content-secondary mb-2">{t('canvas:legendEdgeStates')}</p>
        <ul className="space-y-1.5 text-xs mb-3">
          <li className="flex items-center gap-2"><span className="inline-block w-8 h-0.5 rounded" style={{ backgroundColor: EDGE_HEALTHY_COLOR }} /><span className="text-content-secondary">{t('canvas:edgeStates.healthy')}</span></li>
          <li className="flex items-center gap-2"><span className="inline-block w-8 h-0.5 rounded" style={{ backgroundColor: EDGE_DOWN_COLOR }} /><span className="text-content-secondary">{t('canvas:edgeStates.down')}</span></li>
          <li className="flex items-center gap-2"><span className="inline-block w-8 h-0.5 rounded" style={{ backgroundColor: EDGE_UNKNOWN_COLOR }} /><span className="text-content-secondary">{t('canvas:edgeStates.unknown')}</span></li>
        </ul>
        <p className="text-[0.6875rem] text-content-muted mb-3">{t('canvas:legendAnimation')}</p>
        <p className="text-xs font-medium text-content-secondary mb-2 pt-3 border-t border-border">{t('canvas:legendNodeStates')}</p>
        <ul className="space-y-1.5 text-xs">
          {NODE_STATES.map(({ key, swatch }) => (
            <li key={key} className="flex items-center gap-2">
              <span className={`inline-block w-4 h-3 rounded ${swatch}`} />
              <span className="text-content-secondary">{t(`canvas:nodeStates.${key}`)}</span>
            </li>
          ))}
        </ul>
        {certLayer && (
          <div data-testid="legend-cert-layer">
            <p className="text-xs font-medium text-content-secondary mb-2 mt-3 pt-3 border-t border-border">{t('canvas:certLayer.legendTitle')}</p>
            <ul className="space-y-1.5 text-xs">
              {CERT_LAYER.map(({ key, swatch }) => (
                <li key={key} className="flex items-center gap-2"><span className={`inline-block w-4 h-3 rounded ${swatch}`} /><span className="text-content-secondary">{t(`canvas:certLayer.legend.${key}`)}</span></li>
              ))}
            </ul>
            <p className="text-xs text-content-muted mt-2">{t('canvas:certLayer.legendPath')}</p>
          </div>
        )}
      </div>
    </Panel>
  );
}
