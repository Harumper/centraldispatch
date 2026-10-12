// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Lot UI-3b — the selected domain's issuance path: one edge cd-certs → the terminating node (DNS-01 /
 * HTTP-01, « key » when central, dashed « no key » when the Dispatcher is isolated), the lock on that
 * node; nothing without a selection or with the layer off; no edge on Traefik's own ACME (the lock only).
 */
import '../../i18n';
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Node } from 'reactflow';
import { useIssuanceOverlay, CERT_PATH_EDGE_ID } from './issuanceOverlay';
import type { CertLayer } from './certLayer';

const layer = (over: Partial<CertLayer> = {}): CertLayer => ({ on: true, masterTlsSource: 'CD_FILES', failing: new Set(), challengeByDomain: new Map([['x', 'DNS01']]), ...over });
const nodes = (domain: Record<string, unknown>, selected = true): Node[] => [
  { id: 'cert-manager', type: 'certManagerNode', position: { x: 0, y: 0 }, data: {} },
  { id: 'traefik-m', type: 'traefikNode', position: { x: 0, y: 0 }, data: { id: 'm', parentId: null } },
  { id: 'traefik-d', type: 'traefikNode', position: { x: 0, y: 0 }, data: { id: 'd', parentId: 'm' } },
  { id: 'domain-x', type: 'domainBlockNode', position: { x: 0, y: 0 }, selected, data: { id: 'x', certificateType: 'LETSENCRYPT', traefikId: 'd', ...domain } },
];
const run = (l: CertLayer, n: Node[]) => renderHook(() => useIssuanceOverlay(l, n)).result.current;

describe('useIssuanceOverlay (lot UI-3b)', () => {
  it('a domain ending at the Master (files mode): cd-certs → Master, « DNS-01 · key », the lock on the Master', () => {
    const r = run(layer(), nodes({ tlsTermination: 'MASTER', tlsTerminationActive: 'MASTER' }));
    expect(r.edges).toHaveLength(1);
    expect(r.edges[0]).toMatchObject({ id: CERT_PATH_EDGE_ID, source: 'cert-manager', target: 'traefik-m', label: 'DNS-01 · key →' });
    expect(r.edges[0].style?.strokeDasharray).toBeUndefined();
    expect(r.lock).toEqual({ nodeId: 'traefik-m', kind: 'central' });
  });
  it('an isolated Dispatcher: cd-certs → Dispatcher, dashed, « no key »; the lock on the Dispatcher', () => {
    const r = run(layer(), nodes({ tlsTermination: 'DISPATCHER', tlsTerminationActive: 'DISPATCHER', dispatcherCustody: 'ISOLATED' }));
    expect(r.edges[0]).toMatchObject({ target: 'traefik-d', label: 'DNS-01 · no key' });
    expect(r.edges[0].style?.strokeDasharray).toBeDefined();
    expect(r.lock).toEqual({ nodeId: 'traefik-d', kind: 'isolated' });
  });
  it('Traefik\'s own ACME: no line from cd-certs, the lock still on the Master', () => {
    const r = run(layer({ masterTlsSource: 'TRAEFIK_ACME' }), nodes({}));
    expect(r.edges).toEqual([]);
    expect(r.lock).toEqual({ nodeId: 'traefik-m', kind: 'traefikAcme' });
  });
  it('nothing without a selected domain, or with the layer off', () => {
    expect(run(layer(), nodes({}, false))).toEqual({ edges: [], lock: null });
    expect(run(layer({ on: false }), nodes({}))).toEqual({ edges: [], lock: null });
  });
});
