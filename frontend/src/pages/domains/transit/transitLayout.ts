// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The transit graph's DETERMINISTIC layout (no auto-layout): fixed node size, columns at fixed x with a wide gap,
 * the fan-out's backends stacked a node height + margin apart — nothing can overlap by construction. The edges are
 * smoothstep, right handle → left handle: a vertical trunk just past the source, then a horizontal leg to each target,
 * the padlock pill centred on that leg (each backend has its own row, so pills never stack). Pure.
 */
import { Position, getSmoothStepPath } from 'reactflow';
import { laneOffset, type GraphNode, type TransitGraph } from '../../../lib/transitGraph';

const REM = 16;
export const NODE_W_REM = 14;
export const NODE_H_REM = 9.5;
export const COL_GAP_REM = 9; // ≥ node width + 6rem rhythm: room for the trunk and a pill on each leg
export const ROW_GAP_REM = 2.5;
const TRUNK_PX = 1.5 * REM; // the vertical trunk, just past the source's right edge
const LANE_PX = 2 * REM; // parallel edges (same hop, two states)

/** Top-left of a node, in React Flow px. */
export function nodePosition(n: Pick<GraphNode, 'column' | 'y'>): { x: number; y: number } {
  return { x: n.column * (NODE_W_REM + COL_GAP_REM) * REM, y: n.y * (NODE_H_REM + ROW_GAP_REM) * REM };
}

/** The frame (rem): every column and row with a margin — fitView then only adds a little padding. */
export function frameRem(g: Pick<TransitGraph, 'columns' | 'rows'>): { width: number; height: number } {
  return {
    width: g.columns * NODE_W_REM + Math.max(0, g.columns - 1) * COL_GAP_REM + 4,
    height: g.rows * NODE_H_REM + Math.max(0, g.rows - 1) * ROW_GAP_REM + 4,
  };
}

/** The edge's path and where its pill sits: on the hop's middle when both ends are level, else on the target's leg. */
export function edgeGeometry(e: { sourceX: number; sourceY: number; targetX: number; targetY: number; lane: number; lanes: number }) {
  const off = laneOffset(e.lane, e.lanes, LANE_PX);
  const sy = e.sourceY + off;
  const ty = e.targetY + off;
  const level = Math.abs(e.targetY - e.sourceY) < 1;
  const centerX = level ? (e.sourceX + e.targetX) / 2 : e.sourceX + TRUNK_PX;
  const [path] = getSmoothStepPath({ sourceX: e.sourceX, sourceY: sy, sourcePosition: Position.Right, targetX: e.targetX, targetY: ty, targetPosition: Position.Left, centerX, borderRadius: 8 });
  const label = level ? { x: centerX, y: sy } : { x: (centerX + e.targetX) / 2, y: ty };
  return { path, label };
}
