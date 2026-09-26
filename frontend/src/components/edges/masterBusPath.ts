import { getSmoothStepPath, Position } from 'reactflow';
import { LAYER_Y, MASTER_BUS_OFFSET, MASTER_BUS_CLEARANCE } from '../../stores/canvasBuildNodes';

export interface MasterBusPathInput {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition?: Position;
  targetPosition?: Position;
}

/**
 * Pure path builder (tested): the horizontal "bus" sits at sourceY + MASTER_BUS_OFFSET,
 * clamped above the WAF row (C3): the layout assumes NODE_H-tall cards, but a master
 * card with many badges is taller, which used to push the bus down into the WAF band.
 * A source already below the WAF row (dragged node) keeps the plain offset.
 */
export function masterBusPath(p: MasterBusPathInput): { path: string; centerY: number } {
  const wafTop = LAYER_Y[2];
  const raw = p.sourceY + MASTER_BUS_OFFSET;
  const centerY = p.sourceY < wafTop - MASTER_BUS_CLEARANCE ? Math.min(raw, wafTop - MASTER_BUS_CLEARANCE) : raw;
  const [path] = getSmoothStepPath({
    sourceX: p.sourceX,
    sourceY: p.sourceY,
    sourcePosition: p.sourcePosition ?? Position.Bottom,
    targetX: p.targetX,
    targetY: p.targetY,
    targetPosition: p.targetPosition ?? Position.Top,
    centerY,
    // Elbow exactly on the bus (default offset is 20; keep them equal).
    offset: MASTER_BUS_OFFSET,
  });
  return { path, centerY };
}
