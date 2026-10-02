// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas A2 geometry: element anchor (node wrapper centre or projected flow point) in container coords, nearest window border as start, no line when the window covers its element or the element is off-canvas. */
import { describe, it, expect } from 'vitest';
import { anchorPoint, nearestBorderPoint, leaderPath, computeLeaderLines, type GeometryDeps } from './leaderLines';
import type { CanvasWindowState } from './useCanvasWindows';

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
const container = rect(100, 50, 1280, 800);
const deps = (over: Partial<GeometryDeps> = {}): GeometryDeps => ({
  container,
  nodeRect: (id) => (id === 'traefik-m' ? rect(400, 300, 240, 160) : null),
  flowToScreen: (p) => ({ x: p.x * 2 + 100, y: p.y * 2 + 50 }), // zoom 2, container origin
  windowRect: () => null,
  ...over,
});
const win = (id: string, source: CanvasWindowState['source'], x: number, y: number): CanvasWindowState => ({ id, selection: { kind: 'domain', sel: {} as never }, source, x, y, z: 1 });

describe('anchorPoint', () => {
  it('node → wrapper centre relative to the container; missing wrapper → null', () => {
    expect(anchorPoint({ kind: 'node', nodeId: 'traefik-m' }, deps())).toEqual({ x: 400 + 120 - 100, y: 300 + 80 - 50 });
    expect(anchorPoint({ kind: 'node', nodeId: 'gone' }, deps())).toBeNull();
  });
  it('flow point → projected through flowToScreen then made container-relative (follows zoom/pan)', () => {
    expect(anchorPoint({ kind: 'flow', x: 50, y: 25 }, deps())).toEqual({ x: 100, y: 50 });
  });
});

describe('nearestBorderPoint / leaderPath', () => {
  const box = { x: 100, y: 100, width: 320, height: 200 };
  it('target to the right → right edge at the clamped y; above-left → top-left corner; below → bottom edge', () => {
    expect(nearestBorderPoint(box, { x: 700, y: 150 })).toEqual({ x: 420, y: 150 });
    expect(nearestBorderPoint(box, { x: 10, y: 10 })).toEqual({ x: 100, y: 100 });
    expect(nearestBorderPoint(box, { x: 200, y: 900 })).toEqual({ x: 200, y: 300 });
  });
  it('target inside the window → null (the window covers its element)', () => {
    expect(nearestBorderPoint(box, { x: 200, y: 200 })).toBeNull();
  });
  it('path is a straight segment with one-decimal coordinates', () => {
    expect(leaderPath({ x: 420, y: 150.04 }, { x: 700.26, y: 150 })).toBe('M 420 150 L 700.3 150');
  });
});

describe('computeLeaderLines', () => {
  it('one line per window with an on-screen element; uses the painted window rect when available', () => {
    const windows = [win('a', { kind: 'node', nodeId: 'traefik-m' }, 700, 100), win('b', { kind: 'flow', x: 50, y: 25 }, 400, 400), win('c', { kind: 'node', nodeId: 'gone' }, 0, 0)];
    const lines = computeLeaderLines(windows, deps({ windowRect: (id) => (id === 'a' ? rect(800, 150, 320, 240) : null) }));
    expect(lines.map(l => l.id)).toEqual(['a', 'b']);
    // a: painted window at container (700,100) 320×240; element centre (420,330) → start on the left edge at y=330.
    expect(lines[0]).toMatchObject({ start: { x: 700, y: 330 }, end: { x: 420, y: 330 }, d: 'M 700 330 L 420 330' });
    // b: no painted rect yet → state position with the default box; element (100,50) is above-left → top-left corner.
    expect(lines[1]).toMatchObject({ start: { x: 400, y: 400 }, end: { x: 100, y: 50 } });
  });
  it('a window covering its own element draws nothing', () => {
    const lines = computeLeaderLines([win('a', { kind: 'node', nodeId: 'traefik-m' }, 300, 200)], deps());
    expect(lines).toEqual([]);
  });
});
