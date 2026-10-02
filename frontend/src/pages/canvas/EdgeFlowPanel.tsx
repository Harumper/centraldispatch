/**
 * Canvas interactive Lot 3 — popover anchored at the click point on an EDGE ("flow" mode of
 * the stats popover): the edge's Traefik metrics (FlowMetricsBody, polled 5 s while open) and
 * contextual links. Dismissal (short outside click, Escape) is CanvasPopover's.
 */
import { useTranslation } from 'react-i18next';
import { XMarkIcon, ArrowsRightLeftIcon } from '@heroicons/react/24/outline';
import type { ReferenceType } from '@floating-ui/react';
import type { EdgeFlowSelection } from '../../stores/canvasEdgeFlow';
import { FlowLinks } from './PanelActions';
import CanvasPopover from './CanvasPopover';
import FlowMetricsBody from './FlowMetricsBody';

interface Props { selection: EdgeFlowSelection | null; anchor: ReferenceType | null; onClose: () => void }

export default function EdgeFlowPanel({ selection, anchor, onClose }: Props) {
  const { t } = useTranslation(['canvas']);
  if (!selection) return null;
  return (
    <CanvasPopover anchor={anchor} onClose={onClose} label={t('canvas:flow.title')} testId="edge-flow-panel">
      <div className="flex items-start justify-between p-3 border-b border-border">
        <div className="min-w-0">
          <p className="text-xs text-content-muted flex items-center gap-1"><ArrowsRightLeftIcon className="h-3.5 w-3.5" />{t('canvas:flow.title')} · {selection.instanceName}</p>
          <h3 className="text-content-primary font-semibold truncate" title={selection.title}>{selection.title}</h3>
          <p className="text-[11px] text-content-muted font-mono truncate" title={selection.subtitle}>{selection.subtitle}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t('canvas:stats.close')} className="text-content-secondary hover:text-content-primary p-1"><XMarkIcon className="h-4 w-4" /></button>
      </div>
      <div className="p-3 space-y-3 text-sm">
        <FlowMetricsBody selection={selection} />
      </div>
      <FlowLinks selection={selection} />
    </CanvasPopover>
  );
}
