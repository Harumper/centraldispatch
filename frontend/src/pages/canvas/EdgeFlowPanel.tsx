// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Canvas interactive Lot 3 — detail window opened from an EDGE ("flow" mode): the edge's Traefik metrics (FlowMetricsBody, polled 5 s while open) and
 * contextual links. The window frame is CanvasWindow's; closing is the X or Esc.
 */
import { useTranslation } from 'react-i18next';
import { XMarkIcon, ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { FlowLinks } from './PanelActions';
import CanvasWindow from './CanvasWindow';
import FlowMetricsBody from './FlowMetricsBody';

interface Props { selection: EdgeFlowSelection | null; windowId: string; onClose: () => void }

export default function EdgeFlowPanel({ selection, windowId, onClose }: Props) {
  const { t } = useTranslation(['canvas']);
  if (!selection) return null;
  return (
    <CanvasWindow windowId={windowId} label={t('canvas:flow.title')} testId="edge-flow-panel" header={(
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><ArrowsRightLeftIcon className="h-3.5 w-3.5" />{t('canvas:flow.title')} · {selection.instanceName}</p>
          <h3 className="text-content-primary font-semibold truncate" title={selection.title}>{selection.title}</h3>
          <p className="text-[0.6875rem] text-content-muted font-mono truncate" title={selection.subtitle}>{selection.subtitle}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
    )}>
      <div className="p-3 space-y-3 text-sm">
        <FlowMetricsBody selection={selection} />
      </div>
      <FlowLinks selection={selection} />
    </CanvasWindow>
  );
}
