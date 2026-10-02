// SPDX-License-Identifier: AGPL-3.0-or-later
import { getSmoothStepPath, Position } from 'reactflow';
import { ROW_GAPS } from '../../stores/layoutMetrics';

export interface MasterBusPathInput {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition?: Position;
  targetPosition?: Position;
  /** Bus height computed by the layout (layoutMetrics.busCenterY), carried in edge.data. */
  centerY?: number;
}

/** Elbow of the smoothstep (default 20): never larger than the room between the handles and the bus. */
export const BUS_ELBOW = 20;

/**
 * Pure path builder (tested): the horizontal "bus" sits at the layout-provided centerY
 * (mid-corridor under the master row). Without it (edge built outside the layout) the bus
 * falls back to half a corridor below the source handle. No fictitious clamp any more: the
 * layout knows the real row heights.
 */
export function masterBusPath(p: MasterBusPathInput): { path: string; centerY: number } {
  const centerY = p.centerY ?? p.sourceY + Math.floor(ROW_GAPS.masterCorridor / 2);
  const room = Math.min(Math.abs(centerY - p.sourceY), Math.abs(p.targetY - centerY));
  const [path] = getSmoothStepPath({
    sourceX: p.sourceX,
    sourceY: p.sourceY,
    sourcePosition: p.sourcePosition ?? Position.Bottom,
    targetX: p.targetX,
    targetY: p.targetY,
    targetPosition: p.targetPosition ?? Position.Top,
    centerY,
    offset: Math.max(1, Math.min(BUS_ELBOW, room)),
  });
  return { path, centerY };
}
