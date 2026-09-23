import { getSmoothStepPath, Position } from 'reactflow';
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
