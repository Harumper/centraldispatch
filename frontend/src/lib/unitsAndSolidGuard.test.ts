// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Audit px / palette (night 22→23/10) — two guards over every source file:
 *  - no arbitrary Tailwind value in px / mm (rem, %, clamp only) — except the React Flow node and edge geometry
 *    (components/nodes, components/edges), tied to layoutMetrics' px constants (canvas chantier, listed in the audit);
 *  - no raw solid danger button (`bg-red-600 … hover:bg-red-700` / `text-white`): it is the `btn-danger` token. One listed
 *    exception, ConfirmModal's variant table: its three solid fills carry text-content-primary (dark text on a solid fill
 *    in the light theme) — a rendering decision for the three variants together, not a mechanical swap.
 */
import { describe, it, expect } from 'vitest';

const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const CANVAS_GEOMETRY = /^\/src\/components\/(nodes|edges)\//;
const ARBITRARY_PX = /\[[^\]\s'"`]*\d(?:px|mm)[^\]\s'"`]*\]/g;
const SOLID_EXCEPTIONS = new Set(['/src/components/ConfirmModal.tsx']);
const SOLID_DANGER = /(['"`])[^'"`\n]*\bbg-red-600\b(?!\/)[^'"`\n]*\b(?:hover:bg-red-700|text-white)\b[^'"`\n]*\1/g;

describe('units and solid danger guard', () => {
  it('the scan sees the sources', () => { expect(Object.keys(SOURCES).length).toBeGreaterThan(300); });
  it('no arbitrary px/mm value outside the canvas node geometry', () => {
    const hits = Object.entries(SOURCES).filter(([f]) => !CANVAS_GEOMETRY.test(f)).flatMap(([f, s]) => (s.match(ARBITRARY_PX) ?? []).map((m) => `${f}: ${m}`));
    expect(hits).toEqual([]);
  });
  it('no raw solid danger button — btn-danger instead', () => {
    const hits = Object.entries(SOURCES).filter(([f]) => !SOLID_EXCEPTIONS.has(f)).flatMap(([f, s]) => (s.match(SOLID_DANGER) ?? []).map((m) => `${f}: ${m.slice(0, 80)}`));
    expect(hits).toEqual([]);
  });
});
