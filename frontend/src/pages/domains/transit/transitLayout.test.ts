// SPDX-License-Identifier: AGPL-3.0-or-later
/** The transit graph's deterministic layout: fixed columns and rows that cannot overlap, the fan-out routed trunk → legs, one pill per leg. */
import { describe, it, expect } from 'vitest';
import { COL_GAP_REM, NODE_H_REM, NODE_W_REM, ROW_GAP_REM, edgeGeometry, frameRem, nodePosition } from './transitLayout';

const REM = 16;

describe('transitLayout', () => {
  it('columns at fixed x, a node width + ≥ 6rem apart; rows a node height + margin apart — no two boxes can overlap', () => {
    expect(COL_GAP_REM).toBeGreaterThanOrEqual(6);
    const boxes = [0, 1, 2, 3, 4].flatMap((column) => [0, 1, 2].map((y) => ({ ...nodePosition({ column, y }), w: NODE_W_REM * REM, h: NODE_H_REM * REM })));
    for (const a of boxes) for (const b of boxes) {
      if (a === b) continue;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart).toBe(true);
    }
    expect(nodePosition({ column: 1, y: 0 }).x - (nodePosition({ column: 0, y: 0 }).x + NODE_W_REM * REM)).toBe(COL_GAP_REM * REM);
    expect(nodePosition({ column: 0, y: 1 }).y - NODE_H_REM * REM).toBe(ROW_GAP_REM * REM);
    expect(frameRem({ columns: 5, rows: 3 })).toEqual({ width: 5 * NODE_W_REM + 4 * COL_GAP_REM + 4, height: 3 * NODE_H_REM + 2 * ROW_GAP_REM + 4 });
  });

  it('level hop → the pill in the middle; fan-out → smoothstep right→left, the pill on each target\'s own leg (distinct rows, never stacked)', () => {
    const level = edgeGeometry({ sourceX: 0, sourceY: 100, targetX: 400, targetY: 100, lane: 0, lanes: 1 });
    expect(level.label).toEqual({ x: 200, y: 100 });
    const legs = [0, 192, 384].map((ty) => edgeGeometry({ sourceX: 0, sourceY: 192, targetX: 400, targetY: ty, lane: 0, lanes: 1 }));
    expect(new Set(legs.map((g) => g.label.y)).size).toBe(3); // one pill per backend row
    for (const g of legs) expect(g.label.x).toBeGreaterThan(24); // past the shared trunk
    expect(legs[0].path.startsWith('M')).toBe(true);
    const lanes = [0, 1].map((lane) => edgeGeometry({ sourceX: 0, sourceY: 100, targetX: 400, targetY: 100, lane, lanes: 2 }));
    expect(lanes[0].label.y).not.toBe(lanes[1].label.y); // two states on one hop: two pills, apart
  });
});
