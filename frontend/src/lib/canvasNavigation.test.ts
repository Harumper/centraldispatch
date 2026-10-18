// SPDX-License-Identifier: AGPL-3.0-or-later
/** Canvas Lot 3: an alerting node opens the tab that fixes it; a healthy one opens the default view. */
import { describe, it, expect } from 'vitest';
import { nodeDestination } from './canvasNavigation';

const node = (type: string, data: Record<string, unknown>) => ({ type, data });

describe('nodeDestination', () => {
  it('domain: split-DNS failure → DNS tab (before anything else); no route → Routes tab; healthy → default', () => {
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', localZone: true, localCheckStatus: 'CASCADE_LEAK', routeCount: 0 }))).toBe('/domains/d1?tab=dns');
    expect(nodeDestination(node('domainNode', { id: 'd1', localZone: true, localCheckStatus: 'TXT_MISSING', _count: { routes: 3 } }))).toBe('/domains/d1?tab=dns');
    expect(nodeDestination(node('domainNode', { id: 'd1', localZone: false, localCheckStatus: 'DNS_DOWN', _count: { routes: 3 } }))).toBe('/domains/d1'); // stale status on a non-local domain is not an alert
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', localZone: true, localCheckStatus: 'OK', routeCount: 0 }))).toBe('/domains/d1?tab=routes');
    expect(nodeDestination(node('domainNode', { id: 'd1', routes: [] }))).toBe('/domains/d1?tab=routes');
    expect(nodeDestination(node('domainNode', { id: 'd1', routes: [{}], localZone: true, localCheckStatus: 'OK' }))).toBe('/domains/d1');
  });
  it('domain: certificate alert (default cert / expiring / staging) → the domain\'s TLS view (maison TLS), after DNS and routes; ERROR/OK do not redirect', () => {
    expect(nodeDestination(node('domainNode', { id: 'd1', routes: [{}], certCheckStatus: 'DEFAULT_CERT' }))).toBe('/certificates/domain/d1');
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', routeCount: 2, certCheckStatus: 'EXPIRING' }))).toBe('/certificates/domain/d1');
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', routeCount: 2, certCheckStatus: 'STAGING' }))).toBe('/certificates/domain/d1');
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', routeCount: 0, certCheckStatus: 'DEFAULT_CERT' }))).toBe('/domains/d1?tab=routes'); // no route is the root cause
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', routeCount: 2, certCheckStatus: 'ERROR' }))).toBe('/domains/d1');
    expect(nodeDestination(node('domainBlockNode', { id: 'd1', routeCount: 2, certCheckStatus: 'OK' }))).toBe('/domains/d1');
  });
  it('service: unreachable backend or OFFLINE → backends tab; healthy → default', () => {
    expect(nodeDestination(node('serviceNode', { id: 's1', status: 'ONLINE', backends: [{ backend: { reachable: false } }] }))).toBe('/services/s1?tab=backends');
    expect(nodeDestination(node('serviceNode', { id: 's1', status: 'OFFLINE', backends: [] }))).toBe('/services/s1?tab=backends');
    expect(nodeDestination(node('serviceNode', { id: 's1', status: 'ONLINE', backends: [{ backend: { reachable: true } }] }))).toBe('/services/s1');
  });
  it('instance: recreate required (cache) or config pending → config tab (banner sits above it); healthy → default', () => {
    expect(nodeDestination(node('traefikNode', { id: 'i1' }), { recreateRequired: () => true })).toBe('/containers/i1?tab=config');
    expect(nodeDestination(node('traefikNode', { id: 'i1', configDirty: true }), { recreateRequired: () => false })).toBe('/containers/i1?tab=config');
    expect(nodeDestination(node('traefikNode', { id: 'i1', configDirty: false }), { recreateRequired: () => false })).toBe('/containers/i1');
    expect(nodeDestination(node('traefikNode', { id: 'i1' }))).toBe('/containers/i1'); // unknown drift → default
  });
  it('WAF: stopped / missing / error → WAF page config tab; running or unknown → WAF page; internet/group → nothing', () => {
    expect(nodeDestination(node('wafNode', { dispatcherId: 'i2' }), { wafRuntime: () => 'stopped' })).toBe('/waf/i2?tab=config');
    expect(nodeDestination(node('wafNode', { dispatcherId: 'i2' }), { wafRuntime: () => 'missing' })).toBe('/waf/i2?tab=config');
    expect(nodeDestination(node('wafNode', { dispatcherId: 'i2' }), { wafRuntime: () => 'running' })).toBe('/waf/i2');
    expect(nodeDestination(node('wafNode', { dispatcherId: 'i2' }))).toBe('/waf/i2');
    expect(nodeDestination(node('internetNode', {}))).toBeNull();
    expect(nodeDestination(node('serviceGroupNode', { name: 'x' }))).toBeNull();
  });
});
