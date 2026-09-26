/**
 * Master → dispatcher edge routing: the horizontal segment must sit in the free
 * corridor above the WAF row, never inside it — with or without a WAF present.
 */
import { describe, it, expect } from 'vitest';
import { masterBusPath } from './masterBusPath';
import { LAYER_Y, NODE_H, MASTER_BUS_OFFSET } from '../../stores/canvasBuildNodes';

const MASTER_BOTTOM = LAYER_Y[1] + NODE_H;   // bottom handle of a master card
const WAF_TOP = LAYER_Y[2];
const WAF_BOTTOM = LAYER_Y[2] + NODE_H;
const DISPATCHER_TOP = LAYER_Y[3];

/** Every (x,y) point the SVG path passes through (React Flow writes `x y` on M/L and `x,y` on Q). */
function pathPoints(path: string): Array<{ x: number; y: number }> {
  return Array.from(path.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g))
    .map(m => ({ x: Number(m[1]), y: Number(m[2]) }));
}

describe('MASTER_BUS_OFFSET', () => {
  it('is derived from the rows and lands strictly inside the master/WAF corridor', () => {
    const corridor = WAF_TOP - MASTER_BOTTOM;
    expect(corridor).toBeGreaterThan(0);
    expect(MASTER_BUS_OFFSET).toBeGreaterThan(0);
    expect(MASTER_BUS_OFFSET).toBeLessThan(corridor);
    expect(MASTER_BOTTOM + MASTER_BUS_OFFSET).toBeLessThan(WAF_TOP);
  });
});

describe('masterBusPath', () => {
  it('routes the horizontal segment above the WAF band toward a distant dispatcher (WAF topology)', () => {
    // Master centred over [WAF+dispatcher A | dispatcher B]; edge to B crosses A's column.
    const { path, centerY } = masterBusPath({ sourceX: 340, sourceY: MASTER_BOTTOM, targetX: 680, targetY: DISPATCHER_TOP });

    expect(centerY).toBe(MASTER_BOTTOM + MASTER_BUS_OFFSET);
    expect(centerY).toBeLessThan(WAF_TOP);

    const pts = pathPoints(path);
    const ys = pts.map(p => p.y);
    // The horizontal run is on the bus…
    expect(ys).toContain(centerY);
    // …and inside the WAF row the path only ever moves vertically in the TARGET
    // column (the final drop into dispatcher B): no horizontal travel there, so
    // it cannot cross A's WAF card. (The old midpoint, mid-corridor, did.)
    const inWafBand = pts.filter(p => p.y > WAF_TOP && p.y < WAF_BOTTOM);
    expect(inWafBand.every(p => p.x === 680)).toBe(true);
    const oldMidpoint = (MASTER_BOTTOM + DISPATCHER_TOP) / 2;
    expect(oldMidpoint).toBeGreaterThan(WAF_TOP);
    expect(ys).not.toContain(oldMidpoint);
  });

  it('keeps a clean elbow in both directions (dispatcher to the left)', () => {
    const { path, centerY } = masterBusPath({ sourceX: 680, sourceY: MASTER_BOTTOM, targetX: 100, targetY: DISPATCHER_TOP });
    const pts = pathPoints(path);
    expect(pts[0]).toEqual({ x: 680, y: MASTER_BOTTOM });
    expect(pts[pts.length - 1]).toEqual({ x: 100, y: DISPATCHER_TOP });
    expect(pts.map(p => p.y)).toContain(centerY);
    expect(pts.every(p => p.y >= MASTER_BOTTOM && p.y <= DISPATCHER_TOP)).toBe(true);
  });

  it('without any WAF: a dispatcher straight below gets a plain vertical line, no detour', () => {
    const { path } = masterBusPath({ sourceX: 400, sourceY: MASTER_BOTTOM, targetX: 400, targetY: DISPATCHER_TOP });
    const pts = pathPoints(path);
    expect(pts.every(p => p.x === 400)).toBe(true);
    expect(pts[0].y).toBe(MASTER_BOTTOM);
    expect(pts[pts.length - 1].y).toBe(DISPATCHER_TOP);
  });

  it('without any WAF: a side dispatcher still gets a monotonic bus route (no crossing back)', () => {
    const { path, centerY } = masterBusPath({ sourceX: 400, sourceY: MASTER_BOTTOM, targetX: 900, targetY: DISPATCHER_TOP });
    const ys = pathPoints(path).map(p => p.y);
    // y never decreases along the path: down, across, down.
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1]);
    expect(ys).toContain(centerY);
  });
});

describe('C3 — bus clamped above the WAF row', () => {
  it('a master card taller than NODE_H no longer pushes the bus into the WAF band', () => {
    const tallBottom = WAF_TOP - 30; // real bottom handle of a tall master card, 90px lower than the layout assumes
    const { centerY } = masterBusPath({ sourceX: 100, sourceY: tallBottom, targetX: 600, targetY: WAF_TOP });
    expect(centerY).toBeLessThan(WAF_TOP);
    expect(centerY).toBeLessThanOrEqual(WAF_TOP - 20);
    expect(centerY).toBeGreaterThan(tallBottom);
  });
  it('nominal geometry keeps the derived offset; a source already below the WAF row keeps the plain offset', () => {
    expect(masterBusPath({ sourceX: 0, sourceY: MASTER_BOTTOM, targetX: 0, targetY: DISPATCHER_TOP }).centerY).toBe(MASTER_BOTTOM + MASTER_BUS_OFFSET);
    expect(masterBusPath({ sourceX: 0, sourceY: WAF_BOTTOM + 10, targetX: 0, targetY: WAF_BOTTOM + 300 }).centerY).toBe(WAF_BOTTOM + 10 + MASTER_BUS_OFFSET);
  });
});
