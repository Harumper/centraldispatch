/**
 * Track 2 brique 4 — the WAF per domain:
 *  - ModSecurity rules per domain, by Host (engine, paranoia, thresholds, path exclusions), a domain configured inside
 *    another carved out of the parent's match, every interpolated value re-validated;
 *  - the Master routes ONLY the WAF domains through the Dispatcher's WAF container; the others go direct;
 *  - the container follows the domains (first on → deployed, last off → removed), the Dispatcher's flag derived;
 *  - guards: internal Dispatcher only, no Dispatcher termination, lot 2's refusal kept.
 */
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

type Row = Record<string, any>;
const db = { domain: null as Row | null, instance: null as Row | null, wafCount: 0, terminating: [] as Row[], domainUpdates: [] as Row[], instanceUpdates: [] as Row[] };
jest.unstable_mockModule('../src/config/database.js', () => ({ default: {
  domain: {
    findUnique: async () => db.domain,
    update: async (a: { data: Row }) => { db.domainUpdates.push(a.data); if (db.domain && a.data.wafEnabled !== undefined) db.wafCount += a.data.wafEnabled ? 1 : -1; return {}; },
    count: async () => db.wafCount,
    findMany: async () => db.terminating,
  },
  traefikInstance: {
    findUnique: async () => db.instance,
    update: async (a: { data: Row }) => { db.instanceUpdates.push(a.data); Object.assign(db.instance!, a.data); return {}; },
  },
} }));
const deploy = jest.fn(async () => ({ success: true, containerName: 'waf-beta', routesTotal: 1, exclusionsCount: 0, masterRoutingApplied: true }));
const undeploy = jest.fn(async () => ({ success: true }));
jest.unstable_mockModule('../src/services/waf/wafContainerOps.js', () => ({ deploy, undeploy }));

const { wafHostRules, hostRegex } = await import('../src/services/waf/wafHostRules.js');
const { setDomainWaf } = await import('../src/services/waf/domainWaf.js');
const { generateDynamicConfig } = await import('../src/services/traefik/dynamicConfigGenerator.js');
const { MASTER, GLOBAL_SETTINGS } = await import('./fixtures/acmeBaseline.js');

const dom = (name: string, over: Row = {}) => ({ name, wafEnabled: true, wafMode: 'BLOCK', wafLevel: 'MEDIUM', wafExclusions: [], ...over });

describe('ModSecurity rules per domain, by Host', () => {
  it('a WAF domain → its engine, paranoia and thresholds on its Host (and sub-names); an off domain → nothing', () => {
    const rules = wafHostRules([dom('app.example.test', { wafMode: 'DETECT', wafLevel: 'LOW' }), dom('off.example.test', { wafEnabled: false })]).join('\n');
    expect(rules).toContain(`SecRule REQUEST_HEADERS:Host "@rx ${hostRegex('app.example.test')}" "id:1100000,phase:1,pass,nolog,t:none,t:lowercase,ctl:ruleEngine=DetectionOnly,setvar:tx.blocking_paranoia_level=1,setvar:tx.detection_paranoia_level=1,setvar:tx.inbound_anomaly_score_threshold=10,setvar:tx.outbound_anomaly_score_threshold=8"`);
    expect(rules).not.toContain('off');
    expect(hostRegex('App.Example.test')).toBe('^(?:[a-z0-9-]+\\.)*app\\.example\\.test(?::\\d+)?$');
  });
  it('exclusions are per domain AND path, chained to the domain Host (never global)', () => {
    const rules = wafHostRules([dom('app.example.test', { wafExclusions: [{ path: '/api', ruleIds: ['942100'], target: 'ARGS:q' }] })]);
    expect(rules).toContain(`SecRule REQUEST_HEADERS:Host "@rx ${hostRegex('app.example.test')}" "id:1000000,phase:1,pass,nolog,t:none,t:lowercase,chain"`);
    expect(rules).toContain('  SecRule REQUEST_URI "@beginsWith /api" "t:none,ctl:ruleRemoveTargetById=942100;ARGS:q"');
    expect(rules.join('\n')).not.toMatch(/^SecRule REQUEST_URI/m); // no path-only (global) exclusion any more
  });
  it('a domain configured inside another is carved out of the parent: neither its mode nor its exclusions leak onto it', () => {
    const rules = wafHostRules([dom('sub.example.test', { wafMode: 'DETECT' }), dom('example.test', { wafExclusions: [{ path: '/x', ruleIds: ['1'] }] })]);
    const parent = rules.findIndex((l) => l.includes(`"@rx ${hostRegex('example.test')}"`) && l.includes('id:1100000'));
    expect(rules[parent]).toMatch(/,chain"$/);
    expect(rules[parent + 1]).toBe(`  SecRule REQUEST_HEADERS:Host "!@rx (?:${hostRegex('sub.example.test')})" "t:none,t:lowercase,ctl:ruleEngine=On,setvar:tx.blocking_paranoia_level=2,setvar:tx.detection_paranoia_level=2,setvar:tx.inbound_anomaly_score_threshold=5,setvar:tx.outbound_anomaly_score_threshold=4"`);
    expect(rules.join('\n')).toContain(`!@rx (?:${hostRegex('sub.example.test')})" "t:none,t:lowercase,chain"\n  SecRule REQUEST_URI "@beginsWith /x" "t:none,ctl:ruleRemoveById=1"`); // the parent's exclusion skips the sub-domain too
  });
  it('the generic domain comes first, the more specific last; an injectable value is refused', () => {
    const order = wafHostRules([dom('a.b.example.test'), dom('example.test'), dom('b.example.test')]).filter((l) => l.startsWith('# '));
    expect(order.map((l) => l.split(' ')[1])).toEqual(['example.test', 'b.example.test', 'a.b.example.test']);
    expect(() => wafHostRules([dom('evil.test" "id:1,ctl:ruleEngine=Off')])).toThrow(/could inject/);
    expect(() => wafHostRules([dom('app.example.test', { wafExclusions: [{ path: '/x" "SecRuleEngine Off', ruleIds: ['1'] }] })])).toThrow(/could inject/);
  });
});

describe('Master routing — only the WAF domains cross the WAF', () => {
  const master = (wafEnabled: boolean, container: string | null, domainWaf: boolean) => {
    const m = JSON.parse(JSON.stringify(MASTER));
    const edge = m.children.find((c: Row) => c.name === 'edge');
    Object.assign(edge, { wafEnabled, wafContainerName: container });
    edge.domains = [
      { ...edge.domains[0], name: 'waf.example.test', wafEnabled: domainWaf },
      { ...edge.domains[0], name: 'direct.example.test', wafEnabled: false, id: 'd-direct', routes: edge.domains[0].routes.map((r: Row) => ({ ...r, id: `${r.id.slice(0, 35)}9` })) },
    ];
    return (generateDynamicConfig(m as never, { globalSettings: GLOBAL_SETTINGS } as never) as { http: Row }).http;
  };
  const serviceOf = (http: Row, domain: string) => Object.values(http.routers as Record<string, Row>).find((r) => String(r.rule).includes(domain) && String(r.rule).includes('Host('))?.service;

  it('WAF domain → the -waf service (the container); the other domain of the SAME Dispatcher → direct', () => {
    const http = master(true, 'waf-edge', true);
    expect(serviceOf(http, 'waf.example.test')).toBe('service-dispatcher-traefik-edge-waf');
    expect(serviceOf(http, 'direct.example.test')).toBe('service-dispatcher-traefik-edge');
    expect(http.services['service-dispatcher-traefik-edge-waf'].loadBalancer.servers).toEqual([{ url: 'http://waf-edge:8080' }]);
    expect(http.services['service-dispatcher-traefik-edge'].loadBalancer.servers).toEqual([{ url: 'http://traefik-edge:80' }]);
  });
  it('no WAF container (not wanted, or not deployed yet) → no -waf service, every domain direct', () => {
    const http = master(false, null, false);
    expect(http.services['service-dispatcher-traefik-edge-waf']).toBeUndefined();
    expect(serviceOf(http, 'waf.example.test')).toBe('service-dispatcher-traefik-edge');
  });
});

describe('the container follows the domains; the guards', () => {
  beforeEach(() => {
    deploy.mockClear(); undeploy.mockClear(); db.domainUpdates = []; db.instanceUpdates = []; db.terminating = [];
    db.instance = { role: 'DISPATCHER', wafEnabled: false, wafContainerName: null };
    db.domain = { wafEnabled: false, tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', traefik: { id: 'disp', role: 'DISPATCHER', parentId: 'm', wafEnabled: false } };
    db.wafCount = 0;
  });
  it('first WAF domain → the Dispatcher flag derived true and the container deployed (with the routing flip)', async () => {
    expect(await setDomainWaf('d1', { wafEnabled: true })).toEqual({ ok: true, reconcile: { wanted: true, action: 'deployed', masterRoutingApplied: true, error: undefined } });
    expect([db.instanceUpdates, deploy.mock.calls.length]).toEqual([[{ wafEnabled: true }], 1]);
  });
  it('last WAF domain off → flag false and the container removed; a settings change on a WAF domain re-generates it', async () => {
    db.domain = { ...db.domain!, wafEnabled: true }; db.wafCount = 1; db.instance = { role: 'DISPATCHER', wafEnabled: true, wafContainerName: 'waf-beta' };
    await setDomainWaf('d1', { wafLevel: 'HIGH' });
    expect(deploy).toHaveBeenCalledTimes(1);
    expect((await setDomainWaf('d1', { wafEnabled: false })).ok).toBe(true);
    expect([db.instance.wafEnabled, undeploy.mock.calls.length]).toEqual([false, 1]);
  });
  it('a settings change on a domain whose WAF is off touches no container', async () => {
    expect(await setDomainWaf('d1', { wafLevel: 'HIGH' })).toEqual({ ok: true, reconcile: null });
    expect(deploy).not.toHaveBeenCalled();
  });
  it('guards: not behind an internal Dispatcher (400); the domain ends its TLS on the Dispatcher (409); the Dispatcher terminates others (409, named)', async () => {
    db.domain!.traefik = { id: 'm', role: 'MASTER', parentId: null, wafEnabled: false };
    expect(await setDomainWaf('d1', { wafEnabled: true })).toMatchObject({ ok: false, status: 400, body: { code: 'WAF_NEEDS_INTERNAL_DISPATCHER' } });
    db.domain!.traefik = { id: 'disp', role: 'DISPATCHER', parentId: 'm', wafEnabled: false };
    db.domain!.tlsTerminationActive = 'DISPATCHER';
    expect(await setDomainWaf('d1', { wafEnabled: true })).toMatchObject({ ok: false, status: 409, body: { code: 'WAF_DOMAIN_TERMINATES' } });
    db.domain!.tlsTerminationActive = 'MASTER'; db.terminating = [{ name: 'other.example.test' }];
    expect(await setDomainWaf('d1', { wafEnabled: true })).toMatchObject({ ok: false, status: 409, body: { code: 'WAF_TERMINATION_CONFLICT', domains: ['other.example.test'] } });
    expect([db.domainUpdates.length, deploy.mock.calls.length]).toEqual([0, 0]);
  });
});
