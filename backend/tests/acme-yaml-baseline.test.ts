// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * ACME modes — the generated static + dynamic configs of the existing deployment shape
 * must stay byte-identical across the ACME lots for every DNS_WILDCARD domain (the
 * default every existing row gets). Baseline frozen BEFORE Lot A1 in tests/fixtures/.
 * Regenerate only on purpose: UPDATE_ACME_BASELINE=1 npm test -- acme-yaml-baseline
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { generateStaticConfig } from '../src/services/traefik/staticConfigGenerator.js';
import { lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';
import { BASELINE_CASES, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS, LOCAL_ZONES } from './fixtures/acmeBaseline.js';
import { withoutErrorPages } from './helpers/withoutErrorPages.js';

const file = (name: string, kind: 'static' | 'dynamic') => new URL(`./fixtures/acme-baseline.${name}.${kind}.json`, import.meta.url);
const stable = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

function generate(instance: unknown) {
  const lanOnly = lanOnlyPolicy(GLOBAL_SETTINGS as never, LOCAL_ZONES);
  return {
    static: generateStaticConfig(instance as never, GLOBAL_SETTINGS as never),
    // the branded error pages are added ON TOP of the ACME output: compared without them (helpers/withoutErrorPages.ts)
    dynamic: withoutErrorPages(generateDynamicConfig(instance as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS, lanOnly } as never)),
  };
}

describe('ACME generation baseline (pre-A1 output, DNS_WILDCARD everywhere)', () => {
  for (const c of BASELINE_CASES) {
    it(`${c.name}: static + dynamic identical to the frozen baseline`, () => {
      const out = generate(c.instance);
      for (const kind of ['static', 'dynamic'] as const) {
        const target = file(c.name, kind);
        if (process.env.UPDATE_ACME_BASELINE === '1' || !existsSync(target)) writeFileSync(target, stable(out[kind]));
        expect(stable(out[kind])).toBe(readFileSync(target, 'utf8'));
      }
    });
  }
  it('the baseline really pins the wildcard (main + *.domain SAN) and the single letsencrypt DNS-01 resolver', () => {
    const master = JSON.parse(readFileSync(file('master', 'dynamic'), 'utf8'));
    expect(master.http.routers['router-lab-example-test-root'].tls).toEqual({ certResolver: 'letsencrypt', domains: [{ main: 'lab.example.test', sans: ['*.lab.example.test', '*.phd.lab.example.test'] }] });
    const st = JSON.parse(readFileSync(file('master', 'static'), 'utf8'));
    expect(Object.keys(st.certificatesResolvers)).toEqual(['letsencrypt']);
    expect(st.certificatesResolvers.letsencrypt.acme.dnsChallenge.provider).toBe('ovh');
  });
});
