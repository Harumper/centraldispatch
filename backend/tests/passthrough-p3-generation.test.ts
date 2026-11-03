// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot passthrough (option B), P3 — the generation of `Route.tlsPassthrough`, NON-REGRESSION: for every shape the SAME
 * data is generated with the flag off and on (the https junction present in both — lot 1: no agent); the difference must be
 * EXACTLY the host's TCP router (HostSNI + tls.passthrough, on the HTTPS :443 of the instance that terminates), its TCP
 * service (the service's https junctions) and, for a LAN-only domain, `lan-only-tcp` — nothing else
 * (the HTTP routers, the junction, the Master's passthrough of a Dispatcher domain: unchanged). Where it must not apply
 * (a handover either way, the Master side of a Dispatcher domain, a standalone Dispatcher, a state that drifted since the
 * flag was set) the output is byte-identical. The frozen ACME baselines (no flag) stay byte-identical (acme-yaml-baseline).
 */
import { describe, it, expect, jest } from '@jest/globals';
import { generateDynamicConfig } from '../src/services/traefik/dynamicConfigGenerator.js';
import { lanOnlyPolicy } from '../src/services/traefik/lanOnly.js';
import { MASTER, STANDALONE, GLOBAL_SETTINGS, MIDDLEWARE_PRESETS, LOCAL_ZONES } from './fixtures/acmeBaseline.js';

type Cfg = { http: Record<string, any>; tcp?: Record<string, any> };
type Any = Record<string, any>;
const lanOnly = lanOnlyPolicy(GLOBAL_SETTINGS as never, LOCAL_ZONES);
const dyn = (instance: unknown) => generateDynamicConfig(instance as never, { globalSettings: GLOBAL_SETTINGS, middlewarePresets: MIDDLEWARE_PRESETS, lanOnly } as never) as unknown as Cfg;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const stable = (v: unknown) => JSON.stringify(v, null, 2);
const AGENT_HOST = '10.0.0.99'; // the backend's TLS host (named for history: no agent any more)
const PVE = '22222222-2222-4222-8222-222222222222';
const OWN = '11111111-1111-4111-8111-111111111111';

/** The route gets an https junction (the backend's TLS port — lot 1: no agent involved); the flag as asked. */
function prepare(domains: Any[], name: string, routeId: string, flag: boolean, over: { waf?: boolean; junction?: string } = {}) {
  const d = domains.find((x) => x.name === name)!;
  if (over.waf) d.wafEnabled = true;
  const r = d.routes.find((x: Any) => x.id === routeId);
  r.tlsPassthrough = flag;
  r.service.backends.push({ backendId: 'bk-agent', port: 8443, protocol: over.junction ?? 'https', weight: null, backend: { host: AGENT_HOST } });
}
const lab = MASTER.children[0];
const dispatcherAt = (wish: string, active: string) => ({
  ...clone(lab), id: 'lab-id', role: 'DISPATCHER', parentId: 'master-id', parent: { containerName: 'traefik-master' }, children: [],
  dashboardPort: null, metricsPort: null, httpPort: 80, httpsPort: 443, dockerEnabled: false, dockerExposedByDefault: false, dockerNetwork: null,
  config: null, entryPoints: [], domains: clone(lab.domains).map((d: Any, i: number) => (i === 0 ? { ...d, tlsTermination: wish, tlsTerminationActive: active } : d)),
});
const masterAt = (wish: string, active: string) => {
  const m = clone(MASTER) as Any;
  m.children[0].domains[0] = { ...m.children[0].domains[0], tlsTermination: wish, tlsTerminationActive: active };
  return m;
};
/** Off and on, from the same base; `pick` returns the domains list to prepare. */
function pair(base: () => Any, pick: (i: Any) => Any[], name: string, routeId: string, over = {}) {
  const off = base(); prepare(pick(off), name, routeId, false, over);
  const on = base(); prepare(pick(on), name, routeId, true, over);
  return { off: dyn(off), on: dyn(on) };
}
/** `on` minus the expected additions, the empty TCP sections dropped as the generator does. */
function minus(on: Cfg, router: string, service: string, lanOnlyTcp: boolean): Cfg {
  const c = clone(on); const tcp = c.tcp as Any;
  delete tcp.routers[router]; delete tcp.services[service];
  if (lanOnlyTcp) delete tcp.middlewares['lan-only-tcp'];
  for (const k of ['routers', 'services', 'middlewares']) if (tcp[k] && !Object.keys(tcp[k]).length) delete tcp[k];
  if (!Object.keys(tcp).length) delete c.tcp;
  return c;
}

describe('passthrough P3 — exactly the per-host router, nothing else', () => {
  it('the Master serving the domain: HostSNI on its :443 (websecure), to the agent\'s backend; nothing else moves', () => {
    const { off, on } = pair(() => clone(MASTER), (m) => m.domains, 'own.example.test', OWN);
    const name = 'router-own-11111111-passthrough';
    expect(on.tcp!.routers[name]).toEqual({ rule: 'HostSNI(`own.example.test`)', service: 'service-own-11111111-passthrough', entryPoints: ['websecure'], tls: { passthrough: true } });
    expect(on.tcp!.services['service-own-11111111-passthrough']).toEqual({ loadBalancer: { servers: [{ address: `${AGENT_HOST}:8443` }] } });
    expect(on.tcp!.routers[name].middlewares).toBeUndefined(); // a public domain: no lan-only
    expect(stable(minus(on, name, 'service-own-11111111-passthrough', false))).toBe(stable(off));
    expect(on.http.routers['router-own-11111111']).toEqual(off.http.routers['router-own-11111111']); // the HTTP router stays (SNI wins first)
  });

  it('a Dispatcher the domain is wished AND active at: on ITS terminating :443, + lan-only-tcp (same ranges); nothing else moves', () => {
    const { off, on } = pair(() => dispatcherAt('DISPATCHER', 'DISPATCHER'), (d) => d.domains, 'lab.example.test', PVE);
    const name = 'router-pve-22222222-passthrough';
    expect(on.tcp!.routers[name]).toEqual({ rule: 'HostSNI(`pve.lab.example.test`)', service: 'service-pve-22222222-passthrough', entryPoints: ['websecure'], tls: { passthrough: true }, middlewares: ['lan-only-tcp'] });
    expect(on.tcp!.middlewares['lan-only-tcp']).toEqual({ ipAllowList: { sourceRange: ['10.0.60.0/24'] } });
    expect(on.http.middlewares['lan-only'].ipAllowList.sourceRange).toEqual(on.tcp!.middlewares['lan-only-tcp'].ipAllowList.sourceRange); // one source
    expect(stable(minus(on, name, 'service-pve-22222222-passthrough', true))).toBe(stable(off));
  });

  it('the Master side of that Dispatcher domain: byte-identical (masterPassthrough already passes the whole domain, untouched)', () => {
    const { off, on } = pair(() => masterAt('DISPATCHER', 'DISPATCHER'), (m) => m.children[0].domains, 'lab.example.test', PVE);
    expect(on.tcp!.routers['tcp-lab-example-test-sni']).toBeDefined();
    expect(stable(on)).toBe(stable(off));
  });

  it.each([['DISPATCHER', 'MASTER'], ['MASTER', 'DISPATCHER']])('a handover (wish %s, active %s): no passthrough anywhere — L7 through the https junction', (wish, active) => {
    const d = pair(() => dispatcherAt(wish, active), (i) => i.domains, 'lab.example.test', PVE);
    const m = pair(() => masterAt(wish, active), (i) => i.children[0].domains, 'lab.example.test', PVE);
    expect(stable(d.on)).toBe(stable(d.off));
    expect(stable(m.on)).toBe(stable(m.off));
  });

  it.each([
    ['WAF turned on since', { waf: true }], ['its junction no longer https', { junction: 'http' }],
  ])('a state that drifted (%s): L7 kept, byte-identical, a warning', (_l, over) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { off, on } = pair(() => clone(MASTER), (m) => m.domains, 'own.example.test', OWN, over);
    expect(stable(on)).toBe(stable(off));
    expect(warn.mock.calls.some((c) => String(c[0]).includes('passthrough not applied'))).toBe(true);
    warn.mockRestore();
  });

  it('a standalone Dispatcher: byte-identical (it never ends the TLS by this mechanism)', () => {
    const { off, on } = pair(() => clone(STANDALONE), (s) => s.domains, 'solo.example.test', '77777777-7777-4777-8777-777777777777');
    expect(stable(on)).toBe(stable(off));
  });

  it('lot 1 — several https junctions on the service → every one is a server of the passthrough (balanced), no agent involved', () => {
    const base = () => { const m = clone(MASTER) as Any; m.domains[0].routes[0].service.backends.push({ backendId: 'bk-2', port: 9443, protocol: 'https', weight: null, backend: { host: '10.0.0.98' } }); return m; };
    const { on } = pair(base, (m) => m.domains, 'own.example.test', OWN);
    expect(on.tcp!.services['service-own-11111111-passthrough']).toEqual({ loadBalancer: { servers: [{ address: '10.0.0.98:9443' }, { address: `${AGENT_HOST}:8443` }] } });
  });

  it('precedence on the Master: its own host nested under a Dispatcher domain is carved out of that domain\'s SNI wildcard', () => {
    const base = () => { const m = masterAt('DISPATCHER', 'DISPATCHER'); m.domains[0].name = 'own.lab.example.test'; return m; };
    const { off, on } = pair(base, (m) => m.domains, 'own.lab.example.test', OWN);
    const sni = on.tcp!.routers['tcp-lab-example-test-sni'].rule as string;
    expect(sni).toContain('!(HostSNI(`own.lab.example.test`)'); // existing carving (masterPassthrough), unchanged
    expect(on.tcp!.routers['router-own-11111111-passthrough'].rule).toBe('HostSNI(`own.lab.example.test`)');
    expect(stable(minus(on, 'router-own-11111111-passthrough', 'service-own-11111111-passthrough', false))).toBe(stable(off)); // not a local zone itself
  });
});
