// SPDX-License-Identifier: AGPL-3.0-or-later
/** Pure layout metrics: rows from heights + named gaps, row height = tallest node of the layer, bus mid-corridor. */
import { describe, it, expect } from 'vitest';
import { computeRowY, rowHeightsFrom, layoutMetrics, DEFAULT_ROW_HEIGHTS, GAPS, ROW_GAPS, LAYER_COUNT } from './layoutMetrics';

describe('computeRowY', () => {
  it('stacks rows: y[i+1] = y[i] + height[i] + gap[i]', () => {
    expect(computeRowY([100, 50, 30], [10, 20])).toEqual([0, 110, 180]);
    expect(computeRowY([100], [])).toEqual([0]);
  });
  it('defaults cover every layer, gaps are named and ≥ 48px under the WAF', () => {
    expect(DEFAULT_ROW_HEIGHTS).toHaveLength(LAYER_COUNT);
    expect(GAPS).toHaveLength(LAYER_COUNT - 1);
    expect(ROW_GAPS.wafToDispatcher).toBeGreaterThanOrEqual(48);
    expect(GAPS[2]).toBe(ROW_GAPS.wafToDispatcher);
  });
});

describe('rowHeightsFrom', () => {
  const layerOf = (n: { height?: number | null; layer?: number }) => n.layer ?? 0;
  it('row height = max node height of the layer; unmeasured layers keep their default', () => {
    const nodes = [{ layer: 4, height: 180 }, { layer: 4, height: 227 }, { layer: 4, height: 200 }, { layer: 1, height: 164 }, { layer: 3, height: null }, { layer: 2 }];
    const h = rowHeightsFrom(nodes, layerOf, [10, 20, 30, 40, 50, 60]);
    expect(h).toEqual([10, 164, 30, 40, 227, 60]);
  });
  it('a measured node smaller than the default replaces it (defaults are fallbacks, not minimums)', () => {
    expect(rowHeightsFrom([{ layer: 0, height: 80 }], layerOf, [110, 164, 201, 137, 227, 190])[0]).toBe(80);
  });
});

describe('layoutMetrics', () => {
  it('rows follow the heights and the bus sits mid-corridor under the master row, above the WAF row', () => {
    const m = layoutMetrics([110, 164, 201, 137, 227, 190]);
    expect(m.rowY).toEqual([0, 270, 554, 803, 1120, 1467]);
    expect(m.busCenterY).toBe(270 + 164 + 60);
    expect(m.busCenterY).toBeLessThan(m.rowY[2]);
    // The WAF → dispatcher hop is a real segment now.
    expect(m.rowY[3] - (m.rowY[2] + m.rowHeights[2])).toBe(ROW_GAPS.wafToDispatcher);
  });
  it('taller rows push everything below (a row of domains with badges)', () => {
    const base = layoutMetrics([110, 164, 201, 137, 227, 190]);
    const tall = layoutMetrics([110, 164, 201, 137, 300, 190]);
    expect(tall.rowY.slice(0, 5)).toEqual(base.rowY.slice(0, 5));
    expect(tall.rowY[5]).toBe(base.rowY[5] + 73);
  });
});
