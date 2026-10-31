// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot IA-0a — the TLS house's vocabulary has ONE source (glossary.json) and its renamings hold, FR and EN, core and Pro:
 *  - G1 « délégation » is always qualified (DNS / CNAME / zone / hub / client / challenge) — never bare;
 *  - G2 the Dispatcher is never a « répartiteur » (that word is the load balancer's);
 *  - G3 « garde » (custody) is a noun, never the verb of a termination / key sentence;
 *  - G4 the back leg is « saut vers le backend » — no « axe A/B », « patte arrière », « bridging », « re-chiffrement »;
 *  - A2 (lot IA-2b) a cert agent never « ends » TLS: its certificate encrypts the hop to the backend (« re-chiffré »);
 *  - every $t(glossary:…) reference exists, the glossary is used by the screens, and the real i18n resolves the nesting.
 * The CLI commands and code identifiers are not UI text and are not checked here.
 */
import { describe, it, expect } from 'vitest';
import i18n from './index';

type Tree = { [k: string]: Tree | string | Tree[] | string[] };
type Files = Record<string, { default: Tree }>;
const nsOf = (path: string) => path.match(/ee\/([^/]+)\/i18n\//)?.[1] ?? path.replace(/^.*\//, '').replace(/\.json$/, '');
const load = (files: Files) => Object.entries(files).map(([path, mod]) => [nsOf(path), mod.default] as const);
const FILES = {
  fr: load({ ...import.meta.glob('./fr/*.json', { eager: true }), ...import.meta.glob('../ee/*/i18n/fr.json', { eager: true }) } as Files),
  en: load({ ...import.meta.glob('./en/*.json', { eager: true }), ...import.meta.glob('../ee/*/i18n/en.json', { eager: true }) } as Files),
};

function* strings(tree: unknown, prefix: string): Generator<[string, string]> {
  if (typeof tree === 'string') { yield [prefix, tree]; return; }
  if (Array.isArray(tree)) { for (const [i, v] of tree.entries()) yield* strings(v, `${prefix}.${i}`); return; }
  for (const [k, v] of Object.entries(tree as object)) yield* strings(v, prefix ? `${prefix}.${k}` : k);
}
const all = (lang: 'fr' | 'en') => FILES[lang].flatMap(([ns, tree]) => [...strings(tree, '')].map(([k, v]) => [`${ns}:${k}`, v] as const));

const QUALIFIED = /DNS|CNAME|zone|hub|client|_acme-challenge|challenge/i;
const RULES: Record<'fr' | 'en', Array<{ name: string; bad: RegExp; unless?: RegExp; allow?: string[] }>> = {
  fr: [
    { name: 'G1 « délégation » non qualifiée', bad: /délégation/i, unless: QUALIFIED },
    { name: 'G2 « répartiteur » pour le Dispatcher', bad: /répartiteur(?! de charge)/i, allow: ['canvas:entity.loadBalancer', 'glossary:terms.dispatcher.def'] },
    { name: 'G3 « garde » employé comme verbe', bad: /\bgarde (donc|leurs|la terminaison)|garder le Master/i },
    { name: 'G4 ancien nom du saut vers le backend', bad: /axe [AB]\b|patte arrière|bridging|re-chiffrement/i },
    { name: 'A2 l\'agent présenté comme une terminaison', bad: /agent.*(se termine|termine) sur le backend|(se termine|termine) sur le backend.*agent/i },
  ],
  en: [
    { name: 'G1 unqualified « delegation »', bad: /delegation/i, unless: QUALIFIED },
    { name: 'G3 custody as a verb', bad: /keeps (the TLS termination|their keys)|keeping the Master/i },
    { name: 'G4 old name of the hop to the backend', bad: /axis [AB]\b|back leg|bridging|re-encryption/i },
    { name: 'A2 the agent presented as a termination', bad: /agent.*(ends|terminates) (at|on) the backend|(ends|terminates) (at|on) the backend.*agent/i },
  ],
};

describe('glossary and vocabulary (lot IA-0a)', () => {
  it.each(['fr', 'en'] as const)('%s: no old or ambiguous term left', (lang) => {
    const hits = all(lang).flatMap(([key, v]) => RULES[lang]
      .filter((r) => r.bad.test(v) && !(r.unless?.test(v)) && !(r.allow ?? []).includes(key))
      .map((r) => `${r.name} — ${key}: ${v.slice(0, 90)}`));
    expect(hits).toEqual([]);
  });

  it('every $t(glossary:…) reference exists, in both languages', () => {
    for (const lang of ['fr', 'en'] as const) {
      const glossary = FILES[lang].find(([ns]) => ns === 'glossary')![1];
      const keys = new Set([...strings(glossary, '')].map(([k]) => k));
      const refs = all(lang).flatMap(([, v]) => [...v.matchAll(/\$t\(glossary:([\w.]+)\)/g)].map((m) => m[1]));
      expect(refs.length).toBeGreaterThan(0); // the screens do use it
      expect(refs.filter((r) => !keys.has(r))).toEqual([]);
    }
  });

  it('the real i18n resolves the nesting (FR and EN)', () => {
    expect(i18n.t('certificates:house.col.backend', { lng: 'fr' })).toBe('Saut vers le backend');
    expect(i18n.t('certificates:house.col.backend', { lng: 'en' })).toBe('Hop to the backend');
    expect(i18n.t('settings:subsections.certificates.emission', { lng: 'fr' })).toBe('Émission (réglages communs)');
    expect(i18n.t('certificates:house.axisA.emission', { lng: 'fr' })).toBe('Certificat de ce domaine');
    expect(i18n.t('certificates:cran.BACKEND', { lng: 'fr' })).toBe("Backend : certificat de l'agent"); // lot IA-2b (A2): never a termination
    expect(i18n.t('certificates:cran.BACKEND', { lng: 'en' })).toBe("Backend: agent's certificate");
  });
});
