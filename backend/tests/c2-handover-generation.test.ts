// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot C2 — the handover Master ↔ Dispatcher in the generated configs (pure). Four states of the
 * lab domain (wish / active): M/M steady Master, D/M handed TO the Dispatcher (the Master still
 * terminates, the Dispatcher prepares its :443 and gets its HTTP-01 challenges), D/D steady
 * Dispatcher, M/D handed BACK (passthrough kept, the Master's routers and :80 back). At every state
 * the Dispatcher keeps the plain routers the Master needs — no redirect loop, no missing TLS router.
 * And the Master declares no HTTP-01 resolver for a domain fully at its Dispatcher (it would swallow
 * the Dispatcher's challenges).
 */
import { describe, it, expect } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { generateStaticConfig } from '../src/services/traefik/staticConfigGenerator.js';
import { lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';
import { needsHttpResolver } from '../src/services/traefik/acmeModes.js';
import { MASTER, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS, LOCAL_ZONES } from './fixtures/acmeBaseline.js';

type Cfg = { http: { routers: Record<string, any> }; tcp?: any };
const lanOnly = lanOnlyPolicy(GLOBAL_SETTINGS as never, LOCAL_ZONES);
const dyn = (instance: unknown) => generateDynamicConfig(instance as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS, lanOnly } as never) as unknown as Cfg;
const lab = MASTER.children[0];
const state = (wish: string, active: string) => ({ ...lab.domains[0], tlsTermination: wish, tlsTerminationActive: active });
const masterAt = (wish: string, active: string) => ({ ...MASTER, children: [{ ...lab, domains: [state(wish, active), lab.domains[1]] }, MASTER.children[1]] });
const dispatcherAt = (wish: string, active: string) => ({
  ...lab, id: 'lab-id', role: 'DISPATCHER', parentId: 'master-id', parent: { containerName: 'traefik-master' }, children: [],
  dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null,
  config: null, entryPoints: [], domains: [state(wish, active), lab.domains[1]],
});
const SNI = 'tcp-lab-example-test-sni';
const ROOT = 'router-lab-example-test-root';

describe('lot C2 — the Master side of a handover', () => {
  it('M/M: the Master terminates, nothing else', () => {
    const c = dyn(masterAt('MASTER', 'MASTER'));
    expect([!!c.http.routers[ROOT], !!c.tcp?.routers?.[SNI], !!c.http.routers['dispatch-lab-example-test-acme']]).toEqual([true, false, false]);
  });
  it('D/M (to the Dispatcher): the Master still terminates; only the challenge path goes to the Dispatcher', () => {
    const c = dyn(masterAt('DISPATCHER', 'MASTER'));
    expect([!!c.http.routers[ROOT], !!c.tcp?.routers?.[SNI], !!c.http.routers['dispatch-lab-example-test-http']]).toEqual([true, false, false]);
    expect(c.http.routers['dispatch-lab-example-test-acme']).toMatchObject({ service: 'service-dispatcher-traefik-lab', entryPoints: ['web'] });
    expect(c.http.routers['dispatch-lab-example-test-acme'].rule).toMatch(/PathPrefix\(`\/\.well-known\/acme-challenge\/`\)$/);
  });
  it('D/D: passthrough, the whole :80 handed over, no Master router', () => {
    const c = dyn(masterAt('DISPATCHER', 'DISPATCHER'));
    expect([!!c.http.routers[ROOT], !!c.tcp.routers[SNI], !!c.http.routers['dispatch-lab-example-test-http']]).toEqual([false, true, true]);
  });
  it('M/D (back to the Master): the passthrough stays while the Master gets its certificate; its :80 is the Master\'s again', () => {
    const c = dyn(masterAt('MASTER', 'DISPATCHER'));
    expect([!!c.http.routers[ROOT], !!c.tcp.routers[SNI], !!c.http.routers['dispatch-lab-example-test-http']]).toEqual([true, true, false]);
  });
});

describe('lot C2 — the Dispatcher side of a handover', () => {
  const routers = (wish: string, active: string) => dyn(dispatcherAt(wish, active)).http.routers;
  it('D/M and M/D: the plain router the Master needs AND its own :443 router (no redirect loop, no missing TLS router)', () => {
    for (const [w, a] of [['DISPATCHER', 'MASTER'], ['MASTER', 'DISPATCHER']]) {
      const r = routers(w, a);
      expect([r['router-pve-22222222'].entryPoints, r['router-pve-22222222'].tls]).toEqual([['web'], undefined]);
      expect(r['router-pve-22222222-tls']).toMatchObject({ entryPoints: ['websecure'], tls: { certResolver: 'letsencrypt-http' } });
      expect(r['redirect-router-pve-22222222']).toBeUndefined();
    }
  });
  it('D/D: TLS on :443 and its own redirect on :80 — no plain router left', () => {
    const r = routers('DISPATCHER', 'DISPATCHER');
    expect(r['router-pve-22222222']).toMatchObject({ entryPoints: ['websecure'] });
    expect(r['redirect-router-pve-22222222']).toBeDefined();
    expect(r['router-pve-22222222-tls']).toBeUndefined();
  });
  it('the Dispatcher\'s :443 is declared as soon as the handover starts (a recreate, then the certificate)', () => {
    expect(Object.keys((generateStaticConfig(dispatcherAt('DISPATCHER', 'MASTER') as never, { ...GLOBAL_SETTINGS, acmeServer: 'https://acme-staging-v02.api.letsencrypt.org/directory' } as never) as any).entryPoints)).toContain('websecure');
  });
});

describe('lot C2 — no HTTP-01 resolver on the Master for a domain fully at its Dispatcher', () => {
  const perHost = (wish: string, active: string, waf = false) => ({ domains: [], children: [{ wafEnabled: waf, domains: [{ certMode: 'HTTP_PER_HOST', tlsTermination: wish, tlsTerminationActive: active, certificateType: 'LETSENCRYPT' }] }] });
  it('D/D → none; while the Master still (or again) terminates it, or behind a WAF → declared', () => {
    expect(needsHttpResolver(perHost('DISPATCHER', 'DISPATCHER'))).toBe(false);
    expect([needsHttpResolver(perHost('DISPATCHER', 'MASTER')), needsHttpResolver(perHost('MASTER', 'DISPATCHER')), needsHttpResolver(perHost('DISPATCHER', 'DISPATCHER', true))]).toEqual([true, true, true]);
  });
});
