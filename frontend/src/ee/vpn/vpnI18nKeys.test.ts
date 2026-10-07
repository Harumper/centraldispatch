// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * The `vpn` i18n namespace belongs to the VPN module: every key it uses must exist, and every
 * key it ships must be used (no dead keys left behind by removed screens — F2/F3).
 * Dynamic keys (`state.${s}`) cover their whole subtree; plurals (_one/_other) count once.
 */
import { describe, it, expect } from 'vitest';
import en from './i18n/en.json';

type Tree = { [k: string]: Tree | string };
const flat = (t: Tree, p = ''): string[] => Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [p + k] : flat(v, `${p}${k}.`)));
const base = (k: string) => k.replace(/_(one|other|zero|two|few|many)$/, '');

const sources = import.meta.glob(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const keys = [...new Set(flat(en as Tree).map(base))];

/** Literals that name vpn keys: 'vpn:x.y' anywhere; bare 'x.y' in files whose default namespace is vpn. */
function usages() {
  const exact = new Set<string>(); const prefixes = new Set<string>();
  for (const src of Object.values(sources)) {
    const implicit = /useTranslation\(\s*(?:'vpn'|\[\s*'vpn')/.test(src);
    for (const m of src.matchAll(/(['"`])(vpn:)?([A-Za-z][\w]*(?:\.[\w]+)*\.?)(\$\{|\1)/g)) {
      const [, , ns, path, end] = m;
      if (!ns && !implicit) continue;
      if (end === '${') prefixes.add(path.replace(/\.$/, ''));
      else exact.add(path);
    }
  }
  return { exact, prefixes };
}

describe('vpn namespace keys', () => {
  const { exact, prefixes } = usages();
  it('no dead key: every shipped key is used by the module', () => {
    const covered = (k: string) => exact.has(k) || [...prefixes].some((p) => k.startsWith(`${p}.`));
    expect(keys.filter((k) => !covered(k))).toEqual([]);
  });
  it('no missing key: every vpn:key the module names exists', () => {
    const known = new Set(keys);
    const named = [...exact].filter((k) => k.includes('.') && !known.has(k) && keys.some((x) => x.startsWith(k.split('.')[0] + '.')));
    expect(named).toEqual([]);
  });
});
