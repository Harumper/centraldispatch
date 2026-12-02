// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GHSA-mrhx-c7xc-m3w5 (zod < 4.6.6) — zod parsed EVERY element of an oversized collection and kept one issue per failing
 * element, even past a .max(): with the 10 MB JSON body, one request could allocate gigabytes (measured on zod 3.25: a
 * 1 000 000-element array against .max(10) → 1 000 001 issues, 9 s, +627 MB). Zod 4.6.6 short-circuits a BOUNDED array
 * only — so every array must be bounded, and a record's key count is capped before its entries (boundedRecord).
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

const { CreateRouteSchema } = await import('../src/schemas/route.js');
const { UpdateCanvasStateSchema } = await import('../src/schemas/canvas.js');

const timed = <T>(fn: () => T) => { const t = Date.now(); const r = fn(); return { r, ms: Date.now() - t }; };

describe('oversized collections are refused at once', () => {
  it('a 1 000 000-element array against a bounded array (route middlewares, .max(32)) → a handful of issues, fast', () => {
    const { r, ms } = timed(() => CreateRouteSchema.safeParse({ middlewares: Array(1_000_000).fill(0) }));
    expect(r.success).toBe(false);
    expect(r.success ? 0 : r.error.issues.length).toBeLessThan(10);
    expect(ms).toBeLessThan(2000);
  });
  it('a 300 000-key canvas map → its entries never parsed: the map cap and the payload cap, nothing per entry', () => {
    const positions: Record<string, unknown> = {};
    for (let i = 0; i < 300_000; i++) positions[`k${i}`] = 0;
    const { r } = timed(() => UpdateCanvasStateSchema.safeParse({ positions }));
    expect(r.success).toBe(false);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual(['at most 5000 entries', 'canvas state payload must stay under 200 KB']);
  });
  it('a normal canvas map still validates, its bad entry named', () => {
    expect(UpdateCanvasStateSchema.safeParse({ positions: { a: { x: 1, y: 2 } } }).success).toBe(true);
    const bad = UpdateCanvasStateSchema.safeParse({ positions: { a: { x: 'no' } } });
    expect(bad.success ? [] : bad.error.issues.map((i) => i.path.join('.'))).toEqual(['positions.a.x']);
  });
});

describe('every collection schema is bounded (source scan)', () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } };
  walk(new URL('../src', import.meta.url).pathname);
  const lines = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => ({ at: `${f.split('/src/')[1]}:${i + 1}`, l })));
  it('every z.array(…) carries a .max(…) on its line', () => {
    expect(lines.filter(({ l }) => l.includes('z.array(') && !l.includes('.max(')).map(({ at }) => at)).toEqual([]);
  });
  it('a raw z.record(…) only where no entry can fail (keys and values unconstrained) or inside boundedRecord', () => {
    const raw = lines.filter(({ l }) => /\bz\.record\(/.test(l) && !l.includes('.pipe(z.record(')).map(({ at, l }) => `${at} ${l.trim()}`);
    expect(raw).toEqual([expect.stringMatching(/^schemas\/middleware\.ts:\d+ const TraefikConfigObject = z\.record\(z\.string\(\), z\.unknown\(\)\)/)]);
  });
});
