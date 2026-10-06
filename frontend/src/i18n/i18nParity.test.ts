// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * i18n contract: every key exists in BOTH locales, and no long English sentence
 * is copied verbatim as the French "translation" (the EN fallback mix users saw).
 */
import { describe, it, expect } from 'vitest';

type Tree = { [k: string]: Tree | string };
const en = import.meta.glob('./en/*.json', { eager: true }) as Record<string, { default: Tree }>;
const fr = import.meta.glob('./fr/*.json', { eager: true }) as Record<string, { default: Tree }>;

function flat(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else for (const [k2, v2] of flat(v, key)) out.set(k2, v2);
  }
  return out;
}

// Long identical EN/FR values that are genuinely language-neutral (commands, hostnames,
// pure technical labels). Keep this list short — a sentence should be translated.
const IDENTICAL_OK = new Set<string>([
  'auth.json:version',                      // product name + version
  'backends.json:detail.servicesCount_one', // « service(s) » identique en fr
  'backends.json:detail.servicesCount_other',
  'delegation.json:client.backends_one',    // « backend(s) » identique en fr
  'delegation.json:client.backends_other',
  'backends.json:location.vpn',             // « VPN · {{state}} » badge
  'canvas.json:entity.backendCount',        // « backends » reste en fr
  'canvas.json:node.backendsCount',
  'common.json:exportModal.formats.csv',    // product names
  'containers.json:form.wafProtectionHelp', // stack technique
  'containers.json:detail.configTitle',     // « Config — {{name}} » identique
  'docs.json:waf.owasp.xss',                // nom de l'attaque
  'docs.json:loadBalancer.passHostHeader',  // nom de l'option Traefik
  'docs.json:backends.exampleNextcloud',    // exemples host:port
  'docs.json:backends.exampleGrafana',
  'docs.json:backends.examplePostgres',
  'domains.json:routes.count_other',        // « routes » identique en fr
  'domains.json:certMode.DNS_WILDCARD.name',// nom du challenge
  'services.json:wizardOptions.tagsPlaceholder', // exemple
  'settings.json:keycloak.guide.redirectLabel',  // libellé exact du champ Keycloak
  'settings.json:acmeSection.title',        // ACME / Let's Encrypt
  'settings.json:acmeSummary.dns01',
  'settings.json:acmeSummary.modeSplit',
  'setup.json:diagram.dispatcher',
  'waf.json:overview.subtitle',             // stack technique
]);

describe('i18n parity en/fr', () => {
  const names = Object.keys(en).map((p) => p.replace('./en/', ''));
  it('same namespace files on both sides', () => {
    expect(names.sort()).toEqual(Object.keys(fr).map((p) => p.replace('./fr/', '')).sort());
  });

  it.each(names)('%s: every key exists in both locales', (name) => {
    const e = flat(en[`./en/${name}`].default);
    const f = flat(fr[`./fr/${name}`].default);
    const missingFr = [...e.keys()].filter((k) => !f.has(k));
    const missingEn = [...f.keys()].filter((k) => !e.has(k));
    expect(missingFr, `keys missing in fr/${name}`).toEqual([]);
    expect(missingEn, `keys missing in en/${name}`).toEqual([]);
  });

  it.each(names)('%s: no long English sentence copied verbatim into fr', (name) => {
    const e = flat(en[`./en/${name}`].default);
    const f = flat(fr[`./fr/${name}`].default);
    const suspects = [...e.entries()]
      .filter(([k, v]) => f.get(k) === v && v.length > 15 && v.includes(' '))
      .filter(([k, v]) => !IDENTICAL_OK.has(`${name}:${k}`) && !/^[a-z]+:\/\//.test(v))
      .map(([k, v]) => `${k} = "${v}"`);
    expect(suspects, `fr/${name} looks untranslated (allowlist IDENTICAL_OK if legitimate)`).toEqual([]);
  });
});
