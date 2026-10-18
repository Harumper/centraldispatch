// SPDX-License-Identifier: AGPL-3.0-or-later
/** The transit graph: transitPath's paths (unchanged) folded into one tree — merged nodes, de-duplicated edges, fan-out, the passthrough branch in its own lane. */
import { describe, it, expect } from 'vitest';
import { transitPath } from './transitPath';
import { laneOffset, transitGraph } from './transitGraph';

const master = { id: 'm', name: 'master', parentId: null, entryPoints: [{ routingMode: 'HTTP' }, { routingMode: 'TCP_PASSTHROUGH' }] };
const disp = { id: 'd', name: 'disp', parentId: 'm', wafEnabled: true, wafContainerName: 'waf-d' };
const domain = (over: Record<string, unknown> = {}) => ({ id: 'dom', name: 'example.net', traefikId: 'd', certMode: 'DNS_WILDCARD', tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER', dispatcherCustody: 'ISOLATED', ...over });
const junction = (host: string, protocol: string) => ({ backendId: `b-${host}`, port: 443, protocol, backend: { id: `b-${host}`, name: host, host } });
const svc = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `svc-${id}`, routes: [{ domainId: 'dom', type: 'HTTP' }], backends: [junction('10.0.0.5', 'http')], ...over });
const graphOf = (services: unknown[], d = domain()) => transitGraph(transitPath(d as never, services as never, [master, disp] as never, { masterTlsSource: 'CD_FILES' }));

describe('transitGraph', () => {
  it('the shared prefix ONCE, then a fan-out: two services × backends → Internet, Master, WAF, Dispatcher drawn once, one node per backend', () => {
    const g = graphOf([svc('a'), svc('b', { backends: [junction('10.0.0.6', 'http'), junction('10.0.0.7', 'http')] })]);
    const kinds = g.nodes.map((n) => n.node.kind);
    expect(kinds.filter((k) => k !== 'backend')).toEqual(['internet', 'master', 'waf', 'dispatcher']);
    expect(kinds.filter((k) => k === 'backend')).toHaveLength(3);
    expect(g.columns).toBe(5);
    expect(g.rows).toBe(3);
    expect(g.nodes.find((n) => n.node.kind === 'master')!.y).toBe(1); // the prefix centred on the fan-out
    const prefix = g.edges.filter((e) => e.target !== '' && !e.target.startsWith('backend'));
    expect(prefix.map((e) => [e.source.split(':')[0], e.target.split(':')[0], e.state])).toEqual([['internet', 'master', 'verified'], ['master', 'waf', 'clear'], ['waf', 'dispatcher', 'clear']]); // de-duplicated
    expect(prefix.find((e) => e.source === 'internet')!.services.sort()).toEqual(['svc-a', 'svc-b']);
    expect(g.edges.filter((e) => e.target.startsWith('backend'))).toHaveLength(3);
    expect(g.edges.filter((e) => e.state === 'clear').every((e) => e.gap)).toBe(true); // axis B hole ringed
  });

  it('no WAF → no empty WAF column; the same hop in two states (one backend, verification on for one service, skipped for another) = two edges, two lanes', () => {
    const noWaf = transitGraph(transitPath(domain() as never, [svc('a')] as never, [master, { ...disp, wafEnabled: false, wafContainerName: null }] as never, { masterTlsSource: 'CD_FILES' }));
    expect(noWaf.columns).toBe(4);
    expect(noWaf.nodes.some((n) => n.node.kind === 'waf')).toBe(false);
    const g = graphOf([svc('v', { backends: [junction('nas.example.net', 'https')] }), svc('u', { insecureSkipVerify: true, backends: [junction('nas.example.net', 'https')] })]);
    expect(g.nodes.filter((n) => n.node.kind === 'backend')).toHaveLength(1); // one backend, merged
    const parallels = g.edges.filter((e) => e.lanes > 1);
    expect(parallels.length).toBeGreaterThanOrEqual(2);
    expect(new Set(parallels.map((e) => e.state)).size).toBeGreaterThan(1);
    expect(parallels.map((e) => e.lane).sort()).toEqual([...Array(parallels.length).keys()]);
    expect(laneOffset(0, 2)).toBe(-13);
    expect(laneOffset(1, 2)).toBe(13);
    expect(laneOffset(0, 1)).toBe(0);
  });

  it('paths with nothing (or only the edge part) to draw are listed apart; the passthrough services past the WAF are named', () => {
    const g = graphOf([svc('n', { backends: [] }), svc('udp', { routes: [{ domainId: 'dom', type: 'UDP' }] })]);
    expect(g.listed.map((p) => [p.serviceName, p.unsupported])).toEqual([['svc-n', 'noBackend'], ['svc-udp', 'UDP']]);
    expect(g.nodes.map((n) => n.node.kind)).toEqual(['internet', 'master', 'waf', 'dispatcher']); // the edge part still drawn
    const bypass = graphOf([svc('v', { backends: [junction('nas.example.net', 'https')] })], domain({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER' }));
    expect(bypass.wafBypassed).toEqual(['svc-v']);
  });
});
