/**
 * Master → Dispatcher edge.
 *
 * The built-in `smoothstep` edge puts its horizontal segment at the vertical
 * midpoint between source and target. Between the master row and the
 * dispatcher row that midpoint lands inside the WAF row, so an edge heading to
 * a neighbouring dispatcher was drawn straight across the WAF card.
 *
 * This edge pins the horizontal segment (`centerY`) a fixed distance below the
 * master's bottom handle — mid-way through the free corridor above the WAF row.
 * The distance is derived from the layout constants (see MASTER_BUS_OFFSET), so
 * the bus follows the rows if they ever move. Only master → dispatcher edges use
 * it; every other layer keeps the default smoothstep.
 */
import { memo } from 'react';
import { BaseEdge, getSmoothStepPath, Position, type EdgeProps } from 'reactflow';
import { MASTER_BUS_OFFSET } from '../../stores/canvasBuildNodes';

export interface MasterBusPathInput {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition?: Position;
  targetPosition?: Position;
}

/** Pure path builder (tested): the horizontal "bus" sits at sourceY + MASTER_BUS_OFFSET. */
export function masterBusPath(p: MasterBusPathInput): { path: string; centerY: number } {
  const centerY = p.sourceY + MASTER_BUS_OFFSET;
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

function MasterBusEdge({
  sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd,
}: EdgeProps) {
  const { path } = masterBusPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return <BaseEdge path={path} style={style} markerEnd={markerEnd} />;
}

export default memo(MasterBusEdge);
