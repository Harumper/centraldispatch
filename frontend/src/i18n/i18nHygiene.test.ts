// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-finition — two text defects that kept coming back, guarded:
 *  - an HTML entity (&lt; &gt; &amp;) in a translation renders as is: allowed only where the screen unescapes it
 *    (a <Trans shouldUnescape>), listed here;
 *  - t('ns:key', 'English fallback') shows the English fallback when the key is missing: every such key exists in FR
 *    and EN — except the KNOWN debt below (outside the TLS screens, said in the lot's report, to be closed apart).
 */
import { describe, it, expect } from 'vitest';

type Tree = { [k: string]: Tree | string };
// the sources (as text) and the translations, read through Vite like the parity test (no Node API in the front)
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const CORE = import.meta.glob('/src/i18n/*/*.json', { import: 'default', eager: true }) as Record<string, Tree>;
const EE = import.meta.glob('/src/ee/*/i18n/*.json', { import: 'default', eager: true }) as Record<string, Tree>;
const json = (lang: string, ns: string): Tree | null => CORE[`/src/i18n/${lang}/${ns}.json`] ?? EE[`/src/ee/${ns}/i18n/${lang}.json`] ?? null;
const has = (t: Tree | null, key: string) => key.split('.').reduce<Tree | string | null | undefined>((d, k) => (d && typeof d === 'object' ? d[k] : undefined), t) !== undefined;
function* strings(t: Tree, pre: string): Generator<[string, string]> { for (const [k, v] of Object.entries(t)) { const key = pre ? `${pre}.${k}` : k; if (typeof v === 'string') yield [key, v]; else yield* strings(v, key); } }

/** Rendered by a <Trans shouldUnescape> (the entity becomes the character). */
const UNESCAPED = new Set(['settings:acmeHub.zoneHelp']);
/** Known missing fallback keys OUTSIDE the TLS screens — reported, to be closed by their own lot (never grow this list). */
const KNOWN_MISSING = new Set([
  'services:wizardDomain.newDomainHint', 'domains:searchPlaceholder', 'domains:filters.allSyncStatuses', 'domains:filters.syncOk', 'domains:filters.syncFailed',
  'containers:deployed', 'containers:deployFailed', 'containers:searchPlaceholder', 'notifications:searchPlaceholder', 'domains:syncFailed',
  'domains:newPage.setupLocalDns', 'domains:newPage.setupLocalDnsHelp', 'backends:check',
]);

describe('i18n hygiene (lot IA-finition)', () => {
  it('no HTML entity left in a translation, except where the screen unescapes it', () => {
    const hits: string[] = [];
    for (const [path, tree] of Object.entries({ ...CORE, ...EE })) {
      const ns = path.match(/ee\/([^/]+)\/i18n\//)?.[1] ?? path.replace(/^.*\//, '').replace(/\.json$/, '');
      for (const [k, v] of strings(tree, '')) if (/&(lt|gt|amp);/.test(v) && !UNESCAPED.has(`${ns}:${k}`)) hits.push(`${path}:${k}`);
    }
    expect(hits).toEqual([]);
  });

  it('every t(key, fallback) key exists in FR and EN (no English fallback shown) — outside the known debt', () => {
    const missing = new Set<string>();
    for (const text of Object.values(SOURCES)) {
      for (const m of text.matchAll(/t\('([a-zA-Z]+):([a-zA-Z0-9_.]+)',\s*'/g)) {
        const key = `${m[1]}:${m[2]}`;
        if (!KNOWN_MISSING.has(key) && ['fr', 'en'].some((l) => !has(json(l, m[1]), m[2]))) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
