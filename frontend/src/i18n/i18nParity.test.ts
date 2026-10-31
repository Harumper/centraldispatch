// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * i18n contract: every key exists in BOTH locales, and no long English sentence
 * is copied verbatim as the French "translation" (the EN fallback mix users saw).
 */
import { describe, it, expect } from 'vitest';

type Tree = { [k: string]: Tree | string };
type Files = Record<string, { default: Tree }>;
/** Namespace files keyed `<ns>.json`: core (i18n/<lang>/<ns>.json) and Pro modules (ee/<ns>/i18n/<lang>.json, when present). */
const byNs = (files: Files): Files => Object.fromEntries(Object.entries(files).map(([path, mod]) => {
  const ee = path.match(/ee\/([^/]+)\/i18n\/[a-z]+\.json$/);
  return [ee ? `${ee[1]}.json` : path.replace(/^.*\//, ''), mod];
}));
const en = byNs({ ...import.meta.glob('./en/*.json', { eager: true }), ...import.meta.glob('../ee/*/i18n/en.json', { eager: true }) } as Files);
const fr = byNs({ ...import.meta.glob('./fr/*.json', { eager: true }), ...import.meta.glob('../ee/*/i18n/fr.json', { eager: true }) } as Files);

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
  'certificates.json:house.protections.www.APEX_TO_WWW', // lot IA-1b: « {{name}} → www.{{name}} », a format, not a sentence
  'certificates.json:house.protections.www.WWW_TO_APEX',
  'services.json:wizardOptions.tagsPlaceholder', // exemple
  'settings.json:keycloak.guide.redirectLabel',  // libellé exact du champ Keycloak
  'settings.json:acmeSection.title',        // ACME / Let's Encrypt
  'settings.json:acmeSummary.dns01',
  'settings.json:acmeSummary.modeSplit',
  'setup.json:diagram.dispatcher',
  'waf.json:overview.subtitle',             // stack technique
]);

describe('i18n parity en/fr', () => {
  const names = Object.keys(en);
  it('same namespace files on both sides', () => {
    expect(names.sort()).toEqual(Object.keys(fr).sort());
  });

  it.each(names)('%s: every key exists in both locales', (name) => {
    const e = flat(en[name].default);
    const f = flat(fr[name].default);
    const missingFr = [...e.keys()].filter((k) => !f.has(k));
    const missingEn = [...f.keys()].filter((k) => !e.has(k));
    expect(missingFr, `keys missing in fr/${name}`).toEqual([]);
    expect(missingEn, `keys missing in en/${name}`).toEqual([]);
  });

  it.each(names)('%s: no long English sentence copied verbatim into fr', (name) => {
    const e = flat(en[name].default);
    const f = flat(fr[name].default);
    const suspects = [...e.entries()]
      .filter(([k, v]) => f.get(k) === v && v.length > 15 && v.includes(' '))
      .filter(([k, v]) => !IDENTICAL_OK.has(`${name}:${k}`) && !/^[a-z]+:\/\//.test(v))
      .map(([k, v]) => `${k} = "${v}"`);
    expect(suspects, `fr/${name} looks untranslated (allowlist IDENTICAL_OK if legitimate)`).toEqual([]);
  });
});
