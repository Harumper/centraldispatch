// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Audit px / palette (night 22→23/10) — two guards over every source file:
 *  - no arbitrary Tailwind value in px / mm (rem, %, clamp only) — except the React Flow node and edge geometry
 *    (components/nodes, components/edges), tied to layoutMetrics' px constants (canvas chantier, listed in the audit);
 *  - no raw solid danger button (`bg-red-600 … hover:bg-red-700` / `text-white`): it is the `btn-danger` token;
 *  - no raw solid amber fill (`bg-amber-600|700`, any variant prefix): it is the `btn-warning` / `bg-warning-solid` token
 *    (white on amber-600 was 3.19:1, below AA) — the canvas node geometry aside (its handles, canvas chantier).
 * No exception left: ConfirmModal's three variants now carry their own light text on their solid fill.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const CANVAS_GEOMETRY = /^\/src\/components\/(nodes|edges)\//;
const ARBITRARY_PX = /\[[^\]\s'"`]*\d(?:px|mm)[^\]\s'"`]*\]/g;
const SOLID_AMBER = /(?<![\w-])(?:[a-z-]+:)*bg-amber-[67]00\b(?!\/)/g;
const SOLID_DANGER = /(['"`])[^'"`\n]*\bbg-red-600\b(?!\/)[^'"`\n]*\b(?:hover:bg-red-700|text-white)\b[^'"`\n]*\1/g;

describe('units and solid danger guard', () => {
  it('the scan sees the sources', () => { expect(Object.keys(SOURCES).length).toBeGreaterThan(300); });
  it('no arbitrary px/mm value outside the canvas node geometry', () => {
    const hits = Object.entries(SOURCES).filter(([f]) => !CANVAS_GEOMETRY.test(f)).flatMap(([f, s]) => (s.match(ARBITRARY_PX) ?? []).map((m) => `${f}: ${m}`));
    expect(hits).toEqual([]);
  });
  it('no raw solid danger button — btn-danger instead', () => {
    const hits = Object.entries(SOURCES).flatMap(([f, s]) => (s.match(SOLID_DANGER) ?? []).map((m) => `${f}: ${m.slice(0, 80)}`));
    expect(hits).toEqual([]);
  });
  it('no raw solid amber fill — btn-warning / bg-warning-solid instead', () => {
    const hits = Object.entries(SOURCES).filter(([f]) => !CANVAS_GEOMETRY.test(f)).flatMap(([f, s]) => (s.match(SOLID_AMBER) ?? []).map((m) => `${f}: ${m}`));
    expect(hits).toEqual([]);
  });
});

describe('primary button — AA', () => {
  it('no primary BUTTON on primary-600 any more (white on it is 4.1:1): primary-700 / hover 800 (5.9:1), like BTN_PRIMARY', () => {
    const BUTTON_600 = /(['"`])[^'"`\n]*\bbg-primary-600\b[^'"`\n]*\bhover:bg-primary-(?:500|700)\b[^'"`\n]*\1/g;
    const hits = Object.entries(SOURCES).flatMap(([f, s]) => (s.match(BUTTON_600) ?? []).map((m) => `${f}: ${m.slice(0, 80)}`));
    expect(hits).toEqual([]);
  });
});
