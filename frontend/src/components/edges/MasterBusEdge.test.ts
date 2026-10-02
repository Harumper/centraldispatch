// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Master → dispatcher edge routing: the horizontal segment sits at the bus height the layout
 * computed from the real row heights (edge.data.busCenterY) — never inside the WAF band.
 */
import { describe, it, expect } from 'vitest';
import { masterBusPath, BUS_ELBOW } from './masterBusPath';
import { layoutMetrics, ROW_GAPS } from '../../stores/layoutMetrics';

const H = [110, 164, 201, 137, 227, 190];
const M = layoutMetrics(H);
const MASTER_BOTTOM = M.rowY[1] + H[1];
const WAF_TOP = M.rowY[2];
const WAF_BOTTOM = WAF_TOP + H[2];
const DISPATCHER_TOP = M.rowY[3];
const BUS = M.busCenterY;

/** Every (x,y) point the SVG path passes through (React Flow writes `x y` on M/L and `x,y` on Q). */
function pathPoints(path: string): Array<{ x: number; y: number }> {
  return Array.from(path.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g))
    .map(m => ({ x: Number(m[1]), y: Number(m[2]) }));
}

describe('bus height from the layout', () => {
  it('lands strictly inside the master/WAF corridor, half a corridor below the real master bottom', () => {
    expect(BUS).toBe(MASTER_BOTTOM + ROW_GAPS.masterCorridor / 2);
    expect(BUS).toBeGreaterThan(MASTER_BOTTOM);
    expect(BUS).toBeLessThan(WAF_TOP);
  });
  it('masterBusPath honours the provided centerY; without one it falls back to half a corridor below the source', () => {
    expect(masterBusPath({ sourceX: 0, sourceY: MASTER_BOTTOM, targetX: 0, targetY: DISPATCHER_TOP, centerY: BUS }).centerY).toBe(BUS);
    expect(masterBusPath({ sourceX: 0, sourceY: 500, targetX: 0, targetY: 900 }).centerY).toBe(500 + ROW_GAPS.masterCorridor / 2);
  });
});

describe('masterBusPath', () => {
  it('routes the horizontal segment above the WAF band toward a distant dispatcher (WAF topology)', () => {
    const { path, centerY } = masterBusPath({ sourceX: 340, sourceY: MASTER_BOTTOM, targetX: 680, targetY: DISPATCHER_TOP, centerY: BUS });
    const pts = pathPoints(path);
    expect(pts.map(p => p.y)).toContain(centerY);
    // Inside the WAF row the path only moves vertically in the TARGET column: it cannot cross a WAF card.
    const inWafBand = pts.filter(p => p.y > WAF_TOP && p.y < WAF_BOTTOM);
    expect(inWafBand.every(p => p.x === 680)).toBe(true);
  });

  it('keeps a clean elbow in both directions (dispatcher to the left)', () => {
    const { path, centerY } = masterBusPath({ sourceX: 680, sourceY: MASTER_BOTTOM, targetX: 100, targetY: DISPATCHER_TOP, centerY: BUS });
    const pts = pathPoints(path);
    expect(pts[0]).toEqual({ x: 680, y: MASTER_BOTTOM });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: DISPATCHER_TOP });
    expect(pts.map(p => p.y)).toContain(centerY);
    expect(pts.every(p => p.y >= MASTER_BOTTOM && p.y <= DISPATCHER_TOP)).toBe(true);
  });

  it('a dispatcher straight below gets a plain vertical line, no detour', () => {
    const { path } = masterBusPath({ sourceX: 400, sourceY: MASTER_BOTTOM, targetX: 400, targetY: DISPATCHER_TOP, centerY: BUS });
    const pts = pathPoints(path);
    expect(pts.every(p => p.x === 400)).toBe(true);
    expect(pts[0].y).toBe(MASTER_BOTTOM);
    expect(pts[pts.length - 1].y).toBe(DISPATCHER_TOP);
  });

  it('a side dispatcher gets a monotonic bus route (down, across, down)', () => {
    const { path, centerY } = masterBusPath({ sourceX: 400, sourceY: MASTER_BOTTOM, targetX: 900, targetY: DISPATCHER_TOP, centerY: BUS });
    const ys = pathPoints(path).map(p => p.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
    expect(ys).toContain(centerY);
  });

  it('master → WAF hop (short drop from the bus to the WAF top) stays monotonic: the elbow shrinks to the room available', () => {
    const { path } = masterBusPath({ sourceX: 400, sourceY: MASTER_BOTTOM, targetX: 700, targetY: WAF_TOP, centerY: BUS });
    const ys = pathPoints(path).map(p => p.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
    expect(ys[ys.length - 1]).toBe(WAF_TOP);
    expect(BUS_ELBOW).toBeGreaterThan(0);
  });
});
